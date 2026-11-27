import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import { eq } from "drizzle-orm";
import { db, esquema } from "../../src/db";
import { enviarLeadSalesforce, enviarSalesforceAutomatico, lerConfigSalesforce } from "../../src/lib/salesforce";

test("um upsert concorre com reenvio após perda de resposta sem duplicar o lead remoto", async () => {
  const remotos = new Map<string, string>();
  let patches = 0;
  const servidor = createServer((req, res) => {
    req.resume();
    req.once("end", () => {
      res.setHeader("Content-Type", "application/json");
      if (req.url === "/services/oauth2/token") {
        res.end(JSON.stringify({ instance_url: origem, access_token: "token-teste" }));
        return;
      }
      if (req.method === "PATCH" && req.url?.startsWith("/services/data/v61.0/sobjects/Lead/CorzId__c/")) {
        const chave = req.url.split("/").at(-1)!;
        if (!remotos.has(chave)) remotos.set(chave, "00Q000000000001AAA");
        patches++;
        if (patches === 1) {
          req.socket.destroy();
        } else {
          res.end(JSON.stringify({ success: true, id: remotos.get(chave) }));
        }
        return;
      }
      res.statusCode = 404;
      res.end();
    });
  }).listen(0, "127.0.0.1");
  await once(servidor, "listening");
  const endereco = servidor.address();
  assert.ok(endereco && typeof endereco === "object");
  const origem = `http://127.0.0.1:${endereco.port}`;
  const env = {
    CORZ_AMBIENTE: "teste",
    SALESFORCE_ORIGEM: origem,
    SALESFORCE_CLIENT_ID: "cliente-teste",
    SALESFORCE_CLIENT_SECRET: "segredo-teste",
    SALESFORCE_EXTERNAL_ID: "CorzId__c",
  };
  const id = randomUUID();
  const autor = randomUUID();
  const [configuracao] = await db.select().from(esquema.configuracoes).where(eq(esquema.configuracoes.chave, "salesforce"));
  try {
    const criadoEm = new Date("2099-01-01T12:01:00Z");
    await db.insert(esquema.leads).values({ id, nome: "Teste", empresa: "Empresa", email: "lead@example.test", criadoEm });
    await db.insert(esquema.usuarios).values({ id: autor, nome: "Comercial teste", email: `${autor}@example.test`, senhaHash: "fixture", ativo: false });
    const primeiro = await enviarLeadSalesforce(id, autor, env);
    assert.equal(primeiro.estado, "falhou");
    await db.update(esquema.salesforceTentativas).set({ criadoEm: new Date(Date.now() - 6 * 60_000) })
      .where(eq(esquema.salesforceTentativas.leadId, id));
    const config = {
      ...await lerConfigSalesforce(), automatico: true, automaticoDesde: "2099-01-01T12:00:00.000Z",
    };
    await db.insert(esquema.configuracoes).values({ chave: "salesforce", valor: config })
      .onConflictDoUpdate({ target: esquema.configuracoes.chave, set: { valor: config } });
    const [manual] = await Promise.all([
      enviarLeadSalesforce(id, autor, env),
      enviarSalesforceAutomatico(env),
    ]);
    assert.equal(manual.estado, "enviado");
    assert.equal(remotos.size, 1);
    assert.equal(remotos.has(id), true);
    assert.equal(patches, 2);
    const tentativas = await db.select().from(esquema.salesforceTentativas)
      .where(eq(esquema.salesforceTentativas.leadId, id));
    assert.equal(tentativas.length, 2);
  } finally {
    servidor.closeAllConnections();
    await new Promise<void>((resolve) => servidor.close(() => resolve()));
    await db.delete(esquema.logsAuditoria).where(eq(esquema.logsAuditoria.entidadeId, id));
    await db.delete(esquema.leads).where(eq(esquema.leads.id, id));
    await db.delete(esquema.usuarios).where(eq(esquema.usuarios.id, autor));
    if (configuracao) {
      await db.update(esquema.configuracoes).set({ valor: configuracao.valor, atualizadoEm: configuracao.atualizadoEm })
        .where(eq(esquema.configuracoes.chave, "salesforce"));
    } else {
      await db.delete(esquema.configuracoes).where(eq(esquema.configuracoes.chave, "salesforce"));
    }
  }
});
