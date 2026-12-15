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
  for (const host of ["bio.corz.com.br", "me.corz.com.br"]) {
    for (const caminho of ["/", "/admin", "/joares", "/bio-assets/compartilhar.jpg", "/_next/image"]) {
      assert.equal(requisitar(host, caminho, "GET", extras).status, 421, `${host}${caminho}`);
    }
  }
  assert.equal(requisitar("bio.corz.com.br", "/api/admin/usuarios").status, 421);
  assert.equal(requisitar("outro.example", "/_next/static/app.js").status, 421);
  const permitido = requisitar("lp.corz.com.br", "/", "GET", extras);
  assert.equal(permitido.headers.get("x-middleware-request-x-forwarded-host"), "lp.corz.com.br");
  assert.equal(permitido.headers.get("x-middleware-request-x-forwarded-proto"), "https");
});

test("serve bio e cartões no host institucional e reescreve assets", () => {
  assert.equal(requisitar("corz.com.br", "/bio").status, 200);
  assert.equal(reescrita(requisitar("corz.com.br", "/bio")), null);
  assert.equal(requisitar("corz.com.br", "/bio", "HEAD").status, 200);
  assert.equal(requisitar("corz.com.br", "/bio", "POST").status, 404);
  const barraBio = requisitar("corz.com.br", "/bio/?utm_source=x");
  assert.equal(barraBio.status, 308);
  assert.equal(barraBio.headers.get("location"), "https://corz.com.br/bio?utm_source=x");
  assert.match(barraBio.headers.get("x-robots-tag") ?? "", /\bnoindex\b/);
  assert.equal(requisitar("corz.com.br", "/bio/compartilhar.jpg").status, 404);

  assert.equal(reescrita(requisitar("corz.com.br", "/bio-assets/compartilhar.jpg")), "/bio/compartilhar.jpg");
  for (const [caminho, method] of [
    ["/bio-assets/llms.txt", "GET"],
    ["/bio-assets/nao-existe.png", "GET"],
    ["/bio-assets", "GET"],
    ["/bio-assets/compartilhar.jpg", "POST"],
  ]) {
    assert.equal(requisitar("corz.com.br", caminho, method).status, 404, `${method} ${caminho}`);
  }

  assert.equal(reescrita(requisitar("corz.com.br", "/me/joares")), "/cartoes/joares");
  for (const recurso of ["vcard", "qr.svg", "qr.png", "foto"]) {
    assert.equal(
      reescrita(requisitar("corz.com.br", `/me/joares/${recurso}`)),
      `/cartoes/joares/${recurso}`,
      recurso
    );
  }
  const barraCartao = requisitar("corz.com.br", "/me/joares/");
  assert.equal(barraCartao.status, 308);
  assert.equal(barraCartao.headers.get("location"), "https://corz.com.br/me/joares");
  assert.match(barraCartao.headers.get("x-robots-tag") ?? "", /\bnoindex\b/);

  for (const [caminho, method] of [
    ["/me", "GET"],
    ["/me/", "GET"],
    ["/me/joares", "POST"],
    ["/me/joares/admin", "GET"],
    ["/cartoes/joares", "GET"],
    ["/%63artoes/joares", "GET"],
    ["/%6de/joares", "GET"],
    ["/%62io", "GET"],
    ["/bi%6f", "GET"],
    ["/%62io/", "GET"],
    ["/%62io-assets/compartilhar.jpg", "GET"],
  ]) {
    assert.equal(requisitar("corz.com.br", caminho, method).status, 404, `${method} ${caminho}`);
  }

  assert.equal(requisitar("corz.com.br", "/").status, 200);
  assert.equal(requisitar("corz.com.br", "/solucoes").status, 200);
  for (const caminho of ["/metodologia", "/biografia"]) {
    const resposta = requisitar("corz.com.br", caminho);
    assert.equal(resposta.status, 200, caminho);
    assert.equal(reescrita(resposta), null, caminho);
  }
});

test("reescreve páginas externas conforme o host validado", () => {
  assert.equal(reescrita(requisitar("lp.corz.com.br", "/")), "/checklist");
  assert.equal(requisitar("corz.com.br", "/checklist").status, 404);
  assert.equal(requisitar("corz.com.br", "/%63hecklist").status, 404);
  assert.equal(requisitar("corz.com.br", "/checklist/corz-checklist-ciberseguranca.pdf").status, 404);
  assert.equal(requisitar("corz.com.br", "/lp/assets/foto.jpg").status, 404);
  assert.equal(requisitar("corz.com.br", "/solucoes/conectividade").status, 308);
  assert.equal(requisitar("lp.corz.com.br", "/checklist").status, 404);
  assert.equal(requisitar("lp.corz.com.br", "/checklist/corz-checklist-ciberseguranca.pdf").status, 404);
  assert.equal(requisitar("lp.corz.com.br", "/solucoes/conectividade").status, 404);
  assert.equal(requisitar("lp.corz.com.br", "/solucoes/conectividade/").status, 404);
  assert.equal(requisitar("lp.corz.com.br", "/api/leads", "POST").status, 200);
  assert.equal(requisitar("lp.corz.com.br", "/api/leads").status, 404);
  assert.equal(requisitar("lp.corz.com.br", "/lp/assets/foto.jpg").status, 200);
  assert.equal(requisitar("lp.corz.com.br", "/lp/capa-checklist.jpg").status, 200);
});

test("a requisição interna do otimizador só pode acessar imagens institucionais públicas", () => {
  assert.equal(requisitar(null, "/clientes/mural/lifemed.png").status, 200);
  assert.equal(requisitar(null, "/clientes/mural/lifemed.png", "POST").status, 421);
  assert.equal(requisitar("desconhecido.test", "/clientes/mural/lifemed.png").status, 421);
  assert.equal(requisitar(null, "/lp/compartilhar.jpg").status, 421);
  assert.equal(requisitar(null, "/bio/compartilhar.jpg").status, 421);
  assert.equal(requisitar(null, "/admin/login").status, 421);
  assert.equal(requisitar("bio.corz.com.br", "/_next/image").status, 421);
  assert.equal(requisitar("me.corz.com.br", "/_next/image").status, 421);
});

test("aplica indexação em runtime por host e caminho", (t) => {
  ambiente(t, "producao");
  assert.equal(requisitar("corz.com.br", "/").headers.get("x-robots-tag"), null);
  assert.equal(requisitar("lp.corz.com.br", "/").headers.get("x-robots-tag"), null);
  for (const caminho of [
    "/bio",
    "/bio/",
    "/bio-assets/compartilhar.jpg",
    "/me/joares",
    "/me/joares/",
    "/me/joares/qr.svg",
    "/admin/login",
    "/api/admin/usuarios",
  ]) {
    assert.match(
      requisitar("corz.com.br", caminho).headers.get("x-robots-tag") ?? "",
      /\bnoindex\b/,
      caminho
    );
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

test("isola bio e cartões fora do host institucional", (t) => {
  const anterior = process.env.CORZ_ORIGEM_PAINEL;
  process.env.CORZ_ORIGEM_PAINEL = "https://painel.corz.com.br";
  t.after(() => {
    if (anterior === undefined) delete process.env.CORZ_ORIGEM_PAINEL;
    else process.env.CORZ_ORIGEM_PAINEL = anterior;
  });
  for (const host of ["lp.corz.com.br", "painel.corz.com.br"]) {
    for (const caminho of ["/bio", "/bio-assets/compartilhar.jpg", "/me/joares"]) {
      assert.equal(requisitar(host, caminho).status, 404, `${host}${caminho}`);
    }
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
  assert.equal(requisitar("localhost:3000", "/bio").status, 421);
  assert.equal(requisitar("localhost:3000", "/me/joares").status, 421);
  process.env.CORZ_AMBIENTE = "teste";
  assert.equal(requisitar("localhost:3000", "/").status, 200);
  assert.match(requisitar("localhost:3000", "/").headers.get("x-robots-tag") ?? "", /\bnoindex\b/);
  assert.equal(requisitar("localhost:3000", "/bio").status, 200);
  assert.equal(reescrita(requisitar("localhost:3000", "/me/joares")), "/cartoes/joares");
});
