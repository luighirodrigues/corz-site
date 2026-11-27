import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq, inArray } from "drizzle-orm";
import { db, esquema } from "../../src/db";
import { checklistAvisoChave, gravarLeadChecklist } from "../../src/lib/checklist";
import { expirarLeads } from "../../src/lib/leads";
import { esquemaLeadChecklist } from "../../src/lib/validacao";

const campos = {
  tipo: "MATERIAL",
  origem: "CHECKLIST",
  nome: "Pessoa de Teste",
  email: "pessoa@example.test",
  empresa: "Empresa de Teste",
  cargo: "Gerente",
  unidades: "6 a 20",
  aceite: true,
  utm: { source: "teste", campaign: "checklist" },
};

type AvisoGravado = { para?: string; assunto?: string; anexoEstatico?: string; campos?: unknown[] };

test("checklist exige aceite e uma faixa válida de unidades", () => {
  assert.equal(esquemaLeadChecklist.safeParse(campos).success, true);
  assert.equal(esquemaLeadChecklist.safeParse({ ...campos, aceite: false }).success, false);
  assert.equal(esquemaLeadChecklist.safeParse({ ...campos, unidades: "qualquer" }).success, false);
});

test("duas entregas concorrentes gravam um único aceite e uma única notificação", async () => {
  const chave = randomUUID();
  const dados = esquemaLeadChecklist.parse(campos);
  const pagina = "https://lp.corz.com.br/";
  let id: string | undefined;
  try {
    const respostas = await Promise.all([
      gravarLeadChecklist(dados, chave, pagina, "127.0.0.1"),
      gravarLeadChecklist(dados, chave, pagina, "127.0.0.1"),
    ]);
    assert.ok(respostas.every((resposta) => resposta));
    assert.equal(respostas[0]?.id, respostas[1]?.id);
    assert.equal(respostas.filter((resposta) => resposta?.novo).length, 1);
    id = respostas[0]?.id;
    assert.ok(id);

    const registros = await db.select().from(esquema.leads).where(eq(esquema.leads.chaveEnvio, chave));
    assert.equal(registros.length, 1);
    assert.equal(registros[0]?.origem, "CHECKLIST");
    assert.equal(registros[0]?.materialSlug, "checklist-ciberseguranca");
    assert.ok(registros[0]?.aceiteEm);
    assert.deepEqual(registros[0]?.utm, campos.utm);

    const avisos = await db.select().from(esquema.notificacoes)
      .where(eq(esquema.notificacoes.chave, checklistAvisoChave(id)));
    assert.equal(avisos.length, 1);
    const aviso = avisos[0]?.aviso as AvisoGravado;
    assert.equal(aviso.para, dados.email);
    assert.equal(aviso.assunto, "Seu checklist de cibersegurança CORZ");
    assert.equal(aviso.anexoEstatico, "checklist-ciberseguranca");
    assert.deepEqual(aviso.campos, []);

    const conflito = await gravarLeadChecklist({ ...dados, empresa: "Outra" }, chave, pagina, "127.0.0.1");
    assert.equal(conflito, null);
    const depoisDoConflito = await db.select().from(esquema.notificacoes)
      .where(eq(esquema.notificacoes.chave, checklistAvisoChave(id)));
    assert.equal(depoisDoConflito.length, 1);
    assert.equal((depoisDoConflito[0]?.aviso as AvisoGravado).para, dados.email);
  } finally {
    if (id) await db.delete(esquema.notificacoes).where(eq(esquema.notificacoes.chave, checklistAvisoChave(id)));
    await db.delete(esquema.leads).where(eq(esquema.leads.chaveEnvio, chave));
  }
});

test("a expiração do lead remove a cópia do endereço guardada na fila", async () => {
  const chave = randomUUID();
  const dados = esquemaLeadChecklist.parse({
    ...campos,
    email: `expirado-${randomUUID()}@example.test`,
  });
  let id: string | undefined;
  try {
    const salvo = await gravarLeadChecklist(dados, chave, "https://lp.corz.com.br/", "127.0.0.1");
    assert.ok(salvo);
    id = salvo.id;
    await db.update(esquema.leads)
      .set({ criadoEm: new Date("1970-01-02T00:00:00.000Z") })
      .where(eq(esquema.leads.id, id));

    await expirarLeads();

    const leads = await db.select({ id: esquema.leads.id }).from(esquema.leads)
      .where(inArray(esquema.leads.id, [id]));
    assert.equal(leads.length, 0);
    const avisos = await db.select({ chave: esquema.notificacoes.chave }).from(esquema.notificacoes)
      .where(eq(esquema.notificacoes.chave, checklistAvisoChave(id)));
    assert.equal(avisos.length, 0);
  } finally {
    if (id) await db.delete(esquema.notificacoes).where(eq(esquema.notificacoes.chave, checklistAvisoChave(id)));
    await db.delete(esquema.leads).where(eq(esquema.leads.chaveEnvio, chave));
  }
});
