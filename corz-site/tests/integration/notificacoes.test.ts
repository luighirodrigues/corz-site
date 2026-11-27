import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq } from "drizzle-orm";
import { db, esquema } from "../../src/db";
import { enfileirarAviso, processarAviso, reabrirAviso } from "../../src/lib/notificacoes";

const avisoTeste = {
  para: "teste@example.test",
  assunto: "Teste",
  titulo: "Teste",
  resumo: "Teste",
  campos: [] as [],
};

async function recuarUltimaTentativa(chave: string) {
  await db.update(esquema.notificacoes)
    .set({ ultimaTentativaEm: new Date(Date.now() - 6 * 60_000) })
    .where(eq(esquema.notificacoes.chave, chave));
}

test("reserva um único envio concorrente e permite reenvio após falha", async () => {
  const chave = `teste:${randomUUID()}`;
  try {
    await db.transaction(async (tx) => {
      const aviso = { para: "teste@example.test", assunto: "Teste", titulo: "Teste", resumo: "Teste", campos: [] };
      await enfileirarAviso(tx, chave, aviso);
      await enfileirarAviso(tx, chave, aviso);
    });
    let entregas = 0;
    const enviar = async () => { entregas++; return false; };
    await Promise.all([processarAviso(enviar, chave), processarAviso(enviar, chave)]);
    assert.equal(entregas, 1);
    const [aviso] = await db.select().from(esquema.notificacoes).where(eq(esquema.notificacoes.chave, chave));
    assert.equal(aviso?.estado, "falhou");
    assert.equal(aviso?.tentativas, 1);
    assert.equal(await reabrirAviso(chave), true);
    await processarAviso(async () => true, chave);
    const [enviado] = await db.select().from(esquema.notificacoes).where(eq(esquema.notificacoes.chave, chave));
    assert.equal(enviado?.estado, "enviado");
    assert.equal(enviado?.tentativas, 2);
    assert.equal(await reabrirAviso(chave), false);
  } finally {
    await db.delete(esquema.notificacoes).where(eq(esquema.notificacoes.chave, chave));
  }
});

test("checklist falhado só volta depois de cinco minutos e recupera na tentativa seguinte", async () => {
  const chave = `checklist:${randomUUID()}`;
  try {
    await db.transaction((tx) => enfileirarAviso(tx, chave, avisoTeste));
    let falhas = 0;
    const falhar = async () => { falhas++; return false; };

    assert.equal(await processarAviso(falhar, chave), false);
    let [linha] = await db.select().from(esquema.notificacoes).where(eq(esquema.notificacoes.chave, chave));
    assert.equal(linha?.estado, "falhou");
    assert.equal(linha?.tentativas, 1);

    assert.equal(await processarAviso(falhar, chave), null);
    assert.equal(falhas, 1);

    await recuarUltimaTentativa(chave);
    assert.equal(await processarAviso(falhar, chave), false);
    assert.equal(falhas, 2);

    await recuarUltimaTentativa(chave);
    let entregas = 0;
    const enviar = async () => { entregas++; return true; };
    const resultados = await Promise.all([
      processarAviso(enviar, chave),
      processarAviso(enviar, chave),
    ]);
    assert.equal(entregas, 1);
    assert.equal(resultados.filter((resultado) => resultado === true).length, 1);
    assert.equal(resultados.filter((resultado) => resultado === null).length, 1);

    [linha] = await db.select().from(esquema.notificacoes).where(eq(esquema.notificacoes.chave, chave));
    assert.equal(linha?.estado, "enviado");
    assert.equal(linha?.tentativas, 3);
  } finally {
    await db.delete(esquema.notificacoes).where(eq(esquema.notificacoes.chave, chave));
  }
});

test("a terceira falha do checklist encerra as tentativas", async () => {
  const chave = `checklist:${randomUUID()}`;
  try {
    await db.transaction((tx) => enfileirarAviso(tx, chave, avisoTeste));
    let falhas = 0;
    const falhar = async () => { falhas++; return false; };

    for (let tentativa = 1; tentativa <= 3; tentativa++) {
      await recuarUltimaTentativa(chave);
      assert.equal(await processarAviso(falhar, chave), false);
      assert.equal(falhas, tentativa);
    }

    await recuarUltimaTentativa(chave);
    assert.equal(await processarAviso(falhar, chave), null);
    assert.equal(falhas, 3);
    const [linha] = await db.select().from(esquema.notificacoes).where(eq(esquema.notificacoes.chave, chave));
    assert.equal(linha?.estado, "falhou");
    assert.equal(linha?.tentativas, 3);
  } finally {
    await db.delete(esquema.notificacoes).where(eq(esquema.notificacoes.chave, chave));
  }
});
