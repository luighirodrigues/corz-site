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
const falha = "Não foi possível registrar sua solicitação. Tente novamente em instantes.";

test("recusa confirmar quando a API falha ou devolve um contrato antigo de download", async () => {
  for (const resposta of [
    () => Promise.reject(new TypeError("Falha de rede")),
    () => Promise.resolve(new Response(null, { status: 503 })),
    () => Promise.resolve(new Response(null, { status: 204 })),
    () => Promise.resolve(Response.json({ ok: true, id: "lead-1" }, { status: 202 })),
    () => Promise.resolve(Response.json({ ok: true, entrega: "download" }, { status: 202 })),
    () => Promise.resolve(Response.json(
      { ok: true, id: "lead-1", download: "/checklist/corz-checklist-ciberseguranca.pdf" },
      { status: 201 },
    )),
    () => Promise.resolve(Response.json(
      { ok: true, id: "lead-1", download: "/checklist/corz-checklist-ciberseguranca.pdf" },
      { status: 200 },
    )),
  ]) {
    const resultado = await enviarChecklist(campos, pagina, chave, resposta);
    assert.equal(resultado.entrega, undefined);
    assert.equal(resultado.erro, falha);
  }
});

test("pede revisão dos dados em 422 e preserva a mensagem específica do limite", async () => {
  const revisao = await enviarChecklist(
    campos,
    pagina,
    chave,
    async () => new Response(null, { status: 422 }),
  );
  assert.equal(revisao.erro, "Revise os dados do formulário e tente novamente.");

  const limite = await enviarChecklist(
    campos,
    pagina,
    chave,
    async () => Response.json(
      { ok: false, erro: "Muitos envios seguidos. Tente novamente em alguns minutos." },
      { status: 429 },
    ),
  );
  assert.equal(limite.erro, "Muitos envios seguidos. Tente novamente em alguns minutos.");
  assert.equal(limite.entrega, undefined);
});

test("envia os dados para a própria origem e confirma a entrega por e-mail", async () => {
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
    return Response.json({ ok: true, entrega: "email" }, { status: 202 });
  });
  assert.equal(resultado.entrega, "email");
});
