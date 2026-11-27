import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { NextRequest } from "next/server";
import { proxy } from "../../src/proxy";

function ambiente(t: TestContext, valor: string) {
  const anterior = process.env.CORZ_AMBIENTE;
  process.env.CORZ_AMBIENTE = valor;
  t.after(() => {
    if (anterior === undefined) delete process.env.CORZ_AMBIENTE;
    else process.env.CORZ_AMBIENTE = anterior;
  });
}

function requisitar(host: string | null, caminho: string, method = "GET", extras = {}) {
  const headers = new Headers(extras);
  if (host) headers.set("host", host);
  return proxy(new NextRequest(`http://localhost:3000${caminho}`, { headers, method }));
}

function reescrita(resposta: Response) {
  const destino = resposta.headers.get("x-middleware-rewrite");
  return destino ? new URL(destino).pathname : null;
}

test("exige Host aprovado e ignora x-forwarded-host", () => {
  const extras = { "x-forwarded-host": "corz.com.br" };
  assert.equal(requisitar("outro.example", "/", "GET", extras).status, 421);
  assert.equal(requisitar(null, "/", "GET", extras).status, 421);
  assert.equal(requisitar("bio.corz.com.br", "/admin", "GET", extras).status, 404);
  assert.equal(requisitar("bio.corz.com.br", "/api/admin/usuarios").status, 404);
  assert.equal(requisitar("outro.example", "/_next/static/app.js").status, 421);
  const permitido = requisitar("lp.corz.com.br", "/", "GET", extras);
  assert.equal(permitido.headers.get("x-middleware-request-x-forwarded-host"), "lp.corz.com.br");
  assert.equal(permitido.headers.get("x-middleware-request-x-forwarded-proto"), "https");
});

test("reescreve páginas externas conforme o host validado", () => {
  assert.equal(reescrita(requisitar("bio.corz.com.br", "/")), "/bio");
  assert.equal(reescrita(requisitar("bio.corz.com.br", "/bio-assets/compartilhar.jpg")), "/bio/compartilhar.jpg");
  assert.equal(reescrita(requisitar("lp.corz.com.br", "/")), "/checklist");
  assert.equal(reescrita(requisitar("me.corz.com.br", "/joares")), "/cartoes/joares");
  assert.equal(reescrita(requisitar("me.corz.com.br", "/joares/qr.svg")), "/cartoes/joares/qr.svg");
});

test("a requisição interna do otimizador só pode acessar imagens institucionais públicas", () => {
  assert.equal(requisitar(null, "/clientes/mural/lifemed.png").status, 200);
  assert.equal(requisitar(null, "/clientes/mural/lifemed.png", "POST").status, 421);
  assert.equal(requisitar("desconhecido.test", "/clientes/mural/lifemed.png").status, 421);
  assert.equal(requisitar(null, "/lp/compartilhar.jpg").status, 421);
  assert.equal(requisitar(null, "/bio/compartilhar.jpg").status, 421);
  assert.equal(requisitar(null, "/admin/login").status, 421);
  assert.equal(requisitar("bio.corz.com.br", "/_next/image").status, 404);
});

test("isola os caminhos internos e os recursos de cada host", () => {
  for (const [host, caminho] of [
    ["corz.com.br", "/bio"],
    ["corz.com.br", "/cartoes/joares"],
    ["corz.com.br", "/checklist"],
    ["corz.com.br", "/%63hecklist"],
    ["corz.com.br", "/lp/assets/foto.jpg"],
    ["bio.corz.com.br", "/bio"],
    ["bio.corz.com.br", "/solucoes"],
    ["me.corz.com.br", "/cartoes/joares"],
    ["me.corz.com.br", "/joares/admin"],
    ["lp.corz.com.br", "/checklist"],
    ["lp.corz.com.br", "/solucoes/conectividade"],
    ["lp.corz.com.br", "/checklist/corz-checklist-ciberseguranca.pdf"],
    ["corz.com.br", "/checklist/corz-checklist-ciberseguranca.pdf"],
  ]) {
    assert.equal(requisitar(host, caminho).status, 404, `${host}${caminho}`);
  }
  assert.equal(requisitar("lp.corz.com.br", "/api/leads", "POST").status, 200);
  assert.equal(requisitar("lp.corz.com.br", "/api/leads").status, 404);
  assert.equal(requisitar("lp.corz.com.br", "/lp/assets/foto.jpg").status, 200);
  assert.equal(requisitar("lp.corz.com.br", "/lp/capa-checklist.jpg").status, 200);
  assert.equal(requisitar("corz.com.br", "/solucoes/conectividade").status, 308);
  assert.equal(requisitar("lp.corz.com.br", "/solucoes/conectividade/").status, 404);
});

test("aplica indexação em runtime por host e caminho", (t) => {
  ambiente(t, "producao");
  assert.equal(requisitar("corz.com.br", "/").headers.get("x-robots-tag"), null);
  assert.equal(requisitar("lp.corz.com.br", "/").headers.get("x-robots-tag"), null);
  for (const [host, caminho] of [
    ["bio.corz.com.br", "/"],
    ["me.corz.com.br", "/joares/qr.svg"],
    ["corz.com.br", "/admin/login"],
    ["corz.com.br", "/api/admin/usuarios"],
  ]) {
    assert.match(requisitar(host, caminho).headers.get("x-robots-tag") ?? "", /\bnoindex\b/);
  }
  process.env.CORZ_AMBIENTE = "homologacao";
  assert.match(requisitar("corz.com.br", "/").headers.get("x-robots-tag") ?? "", /\bnoindex\b/);
  assert.match(requisitar("lp.corz.com.br", "/").headers.get("x-robots-tag") ?? "", /\bnoindex\b/);
  for (const caminho of ["/admin/antigo", "/api/admin/antigo"]) {
    const resposta = requisitar("corz.com.br", caminho);
    assert.equal(resposta.headers.get("location"), null);
    assert.match(resposta.headers.get("cache-control") ?? "", /\bno-store\b/);
  }
});

test("permite usar lp.localhost como origem da landing em teste", (t) => {
  ambiente(t, "teste");
  const anterior = process.env.CORZ_ORIGEM_LANDING;
  process.env.CORZ_ORIGEM_LANDING = "http://lp.localhost:3015";
  t.after(() => {
    if (anterior === undefined) delete process.env.CORZ_ORIGEM_LANDING;
    else process.env.CORZ_ORIGEM_LANDING = anterior;
  });
  const resposta = requisitar("lp.localhost:3015", "/");
  assert.equal(reescrita(resposta), "/checklist");
  assert.equal(resposta.headers.get("x-middleware-request-x-forwarded-proto"), "http");
  assert.match(resposta.headers.get("x-robots-tag") ?? "", /\bnoindex\b/);
});

test("preserva saúde no loopback e libera site local só em desenvolvimento e teste", (t) => {
  ambiente(t, "producao");
  assert.equal(requisitar("127.0.0.1:3000", "/api/saude").status, 200);
  assert.equal(requisitar("127.0.0.1:3000", "/").status, 421);
  process.env.CORZ_AMBIENTE = "teste";
  assert.equal(requisitar("localhost:3000", "/").status, 200);
  assert.match(requisitar("localhost:3000", "/").headers.get("x-robots-tag") ?? "", /\bnoindex\b/);
});
