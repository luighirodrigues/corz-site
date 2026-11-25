import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq } from "drizzle-orm";
import { db, esquema } from "../../src/db";
import { gravarLeadChecklist } from "../../src/lib/checklist";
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

test("checklist exige aceite e uma faixa válida de unidades", () => {
  assert.equal(esquemaLeadChecklist.safeParse(campos).success, true);
  assert.equal(esquemaLeadChecklist.safeParse({ ...campos, aceite: false }).success, false);
  assert.equal(esquemaLeadChecklist.safeParse({ ...campos, unidades: "qualquer" }).success, false);
});

test("duas entregas concorrentes gravam um único aceite e retornam o mesmo lead", async () => {
  const chave = randomUUID();
  const dados = esquemaLeadChecklist.parse(campos);
  const pagina = "https://lp.corz.com.br/";
  try {
    const respostas = await Promise.all([
      gravarLeadChecklist(dados, chave, pagina, "127.0.0.1"),
      gravarLeadChecklist(dados, chave, pagina, "127.0.0.1"),
    ]);
    assert.ok(respostas.every((resposta) => resposta));
    assert.equal(respostas[0]?.id, respostas[1]?.id);
    assert.equal(respostas.filter((resposta) => resposta?.novo).length, 1);
    const registros = await db.select().from(esquema.leads).where(eq(esquema.leads.chaveEnvio, chave));
    assert.equal(registros.length, 1);
    assert.equal(registros[0]?.origem, "CHECKLIST");
    assert.equal(registros[0]?.materialSlug, "checklist-ciberseguranca");
    assert.ok(registros[0]?.aceiteEm);
    assert.deepEqual(registros[0]?.utm, campos.utm);
    const conflito = await gravarLeadChecklist({ ...dados, empresa: "Outra" }, chave, pagina, "127.0.0.1");
    assert.equal(conflito, null);
  } finally {
    await db.delete(esquema.leads).where(eq(esquema.leads.chaveEnvio, chave));
  }
});
