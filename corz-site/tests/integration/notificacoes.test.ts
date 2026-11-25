import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq } from "drizzle-orm";
import { db, esquema } from "../../src/db";
import { enfileirarAviso, processarAviso, reabrirAviso } from "../../src/lib/notificacoes";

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
