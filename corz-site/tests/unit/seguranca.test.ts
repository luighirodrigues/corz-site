import assert from "node:assert/strict";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import test from "node:test";
import { NextRequest } from "next/server";
import { proxy } from "../../src/proxy";
import { cifrar, decifrar, subchave } from "../../src/lib/cifra";
import { ErroCorpoGrande, extrairIpDoCliente, lerJsonLimitado } from "../../src/lib/requisicao";
import { esquemaArtigo, esquemaChamado, esquemaLead } from "../../src/lib/validacao";

test("extrai o IP do cliente da direita do X-Forwarded-For conforme proxies confiáveis", () => {
  const headers = new Headers({ "x-forwarded-for": "1.2.3.4, 198.51.100.10, 10.0.0.2" });
  assert.equal(extrairIpDoCliente(headers, { CORZ_PROXIES_CONFIAVEIS: "1" }), "10.0.0.2");
  assert.equal(extrairIpDoCliente(headers, { CORZ_PROXIES_CONFIAVEIS: "2" }), "198.51.100.10");
  assert.equal(extrairIpDoCliente(new Headers({ "x-forwarded-for": "1.2.3.4, 203.0.113.5" }), {}), "203.0.113.5");
  assert.equal(
    extrairIpDoCliente(new Headers({ "x-forwarded-for": "1.2.3.4", "x-real-ip": "203.0.113.9" }), { CORZ_PROXIES_CONFIAVEIS: "0" }),
    "203.0.113.9",
  );
});

test("rejeita corpos JSON maiores que o limite nas rotas públicas", async () => {
  const pequeno = new Request("http://127.0.0.1/api/leads", {
    method: "POST",
    body: JSON.stringify({ nome: "Maria Silva" }),
  });
  assert.deepEqual(await lerJsonLimitado(pequeno, 1024), { nome: "Maria Silva" });

  const grande = new Request("http://127.0.0.1/api/leads", {
    method: "POST",
    body: JSON.stringify({ texto: "a".repeat(500) }),
  });
  await assert.rejects(lerJsonLimitado(grande, 100), ErroCorpoGrande);
});

test("isola subchaves por finalidade via HKDF e mantém leitura de pacotes v1 legados", () => {
  const anterior = process.env.CIFRA_SEGREDO;
  const segredo = Buffer.alloc(32, 9).toString("base64");
  process.env.CIFRA_SEGREDO = segredo;
  try {
    assert.notDeepEqual(subchave("2fa"), subchave("material"));
    assert.notDeepEqual(subchave("material"), subchave("curriculo"));
    assert.notDeepEqual(subchave("curriculo"), subchave("omnisystem"));

    const pacoteV2 = cifrar("SEGREDO-TOTP-2026");
    assert.ok(pacoteV2.startsWith("v2."));
    assert.equal(decifrar(pacoteV2), "SEGREDO-TOTP-2026");

    const iv = randomBytes(12);
    const chaveV1 = createHash("sha256").update(segredo).digest();
    const cifrador = createCipheriv("aes-256-gcm", chaveV1, iv);
    const enc = Buffer.concat([cifrador.update("SEGREDO-LEGADO", "utf8"), cifrador.final()]);
    const pacoteV1 = ["v1", iv.toString("base64url"), cifrador.getAuthTag().toString("base64url"), enc.toString("base64url")].join(".");
    assert.equal(decifrar(pacoteV1), "SEGREDO-LEGADO");
  } finally {
    if (anterior === undefined) delete process.env.CIFRA_SEGREDO;
    else process.env.CIFRA_SEGREDO = anterior;
  }
});

test("bloqueia URLs no campo nome e restringe chaves UTM nos formulários públicos", () => {
  assert.equal(esquemaLead.safeParse({ nome: "João D'Ávila", email: "joao@example.test" }).success, true);
  assert.equal(esquemaLead.safeParse({ nome: "Dr. Carlos Silva", email: "carlos@example.test" }).success, true);
  assert.equal(esquemaLead.safeParse({ nome: "Veja https://evil.example", email: "a@example.test" }).success, false);
  assert.equal(esquemaLead.safeParse({ nome: "Acesse evil.com agora", email: "a@example.test" }).success, false);
  for (const nome of ["Veja exemplo.test.", "Veja exemplo.test-"]) {
    assert.equal(esquemaLead.safeParse({ nome, email: "a@example.test" }).success, false);
  }
  assert.equal(esquemaChamado.safeParse({
    nome: "Clique www.spam.test",
    email: "a@example.test",
    telefone: "53999112233",
    empresa: "Empresa",
    criticidade: "duvida",
    categoria: "tecnologia",
    descricao: "Descrição válida com mais de dez caracteres.",
  }).success, false);

  const lead = esquemaLead.parse({
    nome: "Maria Oliveira",
    email: "maria@example.test",
    utm: { utm_source: "ads", chave_arbitraria: "x".repeat(150) } as Record<string, string>,
  });
  assert.deepEqual(lead.utm, { utm_source: "ads" });
});

test("valida capaUrl, seoImagem e canonical dos artigos", () => {
  const base = {
    titulo: "Artigo de segurança",
    slug: "artigo-de-seguranca",
    resumo: "Resumo suficientemente longo para passar na validação editorial.",
    conteudo: "<p>Conteúdo válido.</p>",
    status: "RASCUNHO",
  };
  assert.equal(esquemaArtigo.safeParse({ ...base, capaUrl: "/api/midias/abc-123", canonical: "https://corz.com.br/blog/artigo" }).success, true);
  assert.equal(esquemaArtigo.safeParse({ ...base, capaUrl: "https://evil.example/rastreador.png" }).success, false);
  assert.equal(esquemaArtigo.safeParse({ ...base, seoImagem: "http://corz.com.br/foto.jpg" }).success, false);
  assert.equal(esquemaArtigo.safeParse({ ...base, canonical: "https://outro.example/copia" }).success, false);
});

test("isola o painel em host dedicado quando CORZ_ORIGEM_PAINEL está configurado", () => {
  const anterior = process.env.CORZ_ORIGEM_PAINEL;
  process.env.CORZ_ORIGEM_PAINEL = "https://painel.corz.com.br";
  try {
    const adminNoSite = proxy(new NextRequest("http://localhost:3000/admin/login", { headers: { host: "corz.com.br" } }));
    assert.equal(adminNoSite.status, 404);
    const apiNoSite = proxy(new NextRequest("http://localhost:3000/api/admin/sessao", { headers: { host: "corz.com.br" }, method: "POST" }));
    assert.equal(apiNoSite.status, 404);
    const adminNoPainel = proxy(new NextRequest("http://localhost:3000/admin/login", { headers: { host: "painel.corz.com.br" } }));
    assert.equal(adminNoPainel.status, 200);
    assert.match(adminNoPainel.headers.get("content-security-policy") ?? "", /strict-dynamic/);
    assert.doesNotMatch(adminNoPainel.headers.get("content-security-policy") ?? "", /googletagmanager/);
    const blogNoPainel = proxy(new NextRequest("http://localhost:3000/blog", { headers: { host: "painel.corz.com.br" } }));
    assert.equal(blogNoPainel.status, 404);
  } finally {
    if (anterior === undefined) delete process.env.CORZ_ORIGEM_PAINEL;
    else process.env.CORZ_ORIGEM_PAINEL = anterior;
  }
});
