import assert from "node:assert/strict";
import test from "node:test";
import { enviarChecklist } from "../../src/app/(externos)/checklist/captura";

const campos = {
  nome: "Pessoa de Teste",
  email: "pessoa@example.test",
  empresa: "Empresa",
  cargo: "Diretora",
  unidades: "6 a 20",
  telefone: "",
  site: "",
};
const pagina = new URL("https://lp.corz.com.br/?utm_campaign=checklist&utm_source=site");
const chave = "f623beba-0750-4c36-ad65-7c046e84ff81";
const download = "/checklist/corz-checklist-ciberseguranca.pdf";

test("recusa liberar o PDF quando a gravação não foi confirmada", async () => {
  for (const resposta of [
    () => Promise.reject(new TypeError("Falha de rede")),
    () => Promise.resolve(new Response(null, { status: 503 })),
    () => Promise.resolve(new Response(null, { status: 204 })),
    () => Promise.resolve(Response.json({ ok: true, download })),
    () => Promise.resolve(Response.json({ ok: true, id: "lead-1", download: "//outro.example.test/arquivo.pdf" })),
  ]) {
    const resultado = await enviarChecklist(campos, pagina, chave, resposta);
    assert.equal(resultado.download, undefined);
  }
});

test("envia os dados para a própria origem e usa a URL do PDF confirmada pela API", async () => {
  const resultado = await enviarChecklist(campos, pagina, chave, async (url, init) => {
    assert.equal(url, "/api/leads");
    assert.equal(init?.method, "POST");
    assert.equal(new Headers(init?.headers).get("Idempotency-Key"), chave);
    assert.deepEqual(JSON.parse(String(init?.body)), {
      ...campos,
      tipo: "MATERIAL",
      origem: "CHECKLIST",
      aceite: true,
      pagina: "lp.corz.com.br/",
      utm: { source: "site", campaign: "checklist" },
    });
    return Response.json({ ok: true, id: "lead-1", download }, { status: 201 });
  });
  assert.equal(resultado.download, download);
});
