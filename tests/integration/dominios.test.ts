import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { request } from "node:http";
import { createServer, type AddressInfo } from "node:net";
import { resolve } from "node:path";
import test, { type TestContext } from "node:test";
import { setTimeout as esperar } from "node:timers/promises";

const executavel = resolve(".next/standalone/server.js");
const semBuild = !existsSync(executavel);
const aviso = "Execute npm run build para verificar os domínios no servidor standalone.";

async function portaDisponivel() {
  const reserva = createServer().listen(0, "127.0.0.1");
  await once(reserva, "listening");
  const { port } = reserva.address() as AddressInfo;
  reserva.close();
  await once(reserva, "close");
  return port;
}

async function iniciar(t: TestContext, ambiente: string, origens: Record<string, string>) {
  const port = await portaDisponivel();
  const ambienteFilho = { ...process.env };
  delete ambienteFilho.CORZ_ORIGEM_BIO;
  delete ambienteFilho.CORZ_ORIGEM_CARTOES;
  const servidor = spawn(process.execPath, [executavel], {
    env: {
      ...ambienteFilho,
      NODE_ENV: "production",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      CORZ_AMBIENTE: ambiente,
      CORZ_ORIGEM_SITE: origens.site,
      CORZ_ORIGEM_LANDING: origens.landing,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const encerrado = once(servidor, "close");
  t.after(async () => {
    servidor.kill();
    await encerrado;
  });
  let log = "";
  servidor.stdout.on("data", (dados) => { log += dados; });
  servidor.stderr.on("data", (dados) => { log += dados; });
  const consultar = (host: string, path: string, options: { method?: string; headers?: Record<string, string>; body?: string } = {}) =>
    new Promise<{ status: number; headers: import("node:http").IncomingHttpHeaders; body: string }>((ok, erro) => {
      const req = request({
        hostname: "127.0.0.1",
        port,
        path,
        method: options.method ?? "GET",
        headers: { host, ...options.headers },
        timeout: 15_000,
      }, (res) => {
        res.setEncoding("utf8");
        let body = "";
        res.on("data", (dados) => { body += dados; });
        res.on("error", erro);
        res.on("end", () => ok({ status: res.statusCode ?? 0, headers: res.headers, body }));
      });
      req.on("error", erro);
      req.on("timeout", () => req.destroy(new Error("Tempo limite da requisição HTTP.")));
      req.end(options.body);
    });

  const prazo = Date.now() + 30_000;
  while (Date.now() < prazo && servidor.exitCode === null) {
    try {
      const saude = await consultar(`127.0.0.1:${port}`, "/api/saude");
      assert.equal(saude.status, process.env.DATABASE_URL ? 200 : 503, saude.body);
      return consultar;
    } catch (erro) {
      if ((erro as NodeJS.ErrnoException).code !== "ECONNREFUSED") throw erro;
      await esperar(100);
    }
  }
  assert.fail(`O servidor standalone não iniciou.\n${log}`);
}

const producao = {
  site: "https://corz.com.br",
  landing: "https://lp.corz.com.br",
};
const homologacao = {
  site: "https://site-hml.corz.com.br",
  landing: "https://lp-hml.corz.com.br",
};
const HOSTS_ANTIGOS = ["bio.corz.com.br", "me.corz.com.br", "bio-hml.corz.com.br", "me-hml.corz.com.br"];
const ROTA_BIO_OU_CARTAO = /^\/(?:bio|me)(?:\/|$)/;
const noindex = /\bnoindex\b/;
const metaNoindex = /<meta name="robots" content="[^"]*\bnoindex\b/;
const host = (origem: string) => new URL(origem).host;

test("promove o mesmo standalone entre homologação e produção", {
  skip: semBuild && process.env.CORZ_TESTE_STANDALONE !== "1" ? aviso : false,
  timeout: 120_000,
}, async (t) => {
  assert.ok(!semBuild, aviso);
  for (const [modo, origens] of [["homologacao", homologacao], ["producao", producao]] as const) {
    await t.test(modo, async (subteste) => {
      const consultar = await iniciar(subteste, modo, origens);
      const site = host(origens.site);
      const lp = host(origens.landing);
      const indexa = modo === "producao";

      const urlImagem = "/_next/image?url=%2Fclientes%2Fmural%2Flifemed.png&w=256&q=75";
      const imagem = await consultar(site, urlImagem, { headers: { accept: "image/webp" } });
      assert.equal(imagem.status, 200, typeof imagem.body === "string" && imagem.body.length < 160 ? imagem.body : "/_next/image");
      assert.match(imagem.headers["content-type"] ?? "", /^image\//);
      assert.equal((await consultar("desconhecido.test", urlImagem)).status, 421);

      const bio = await consultar(site, "/bio");
      assert.equal(bio.status, 200);
      const canonicaBio = bio.body.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
      assert.equal(canonicaBio && new URL(canonicaBio).href, `${producao.site}/bio`);
      assert.match(bio.body, metaNoindex);
      assert.match(String(bio.headers["x-robots-tag"] ?? ""), noindex);
      assert.doesNotMatch(bio.body, /googletagmanager/i);

      const bioBarra = await consultar(site, "/bio/");
      assert.equal(bioBarra.status, 308);
      assert.equal(bioBarra.headers.location, `${origens.site}/bio`);
      assert.match(String(bioBarra.headers["x-robots-tag"] ?? ""), noindex);

      const bioPost = await consultar(site, "/bio", { method: "POST" });
      assert.equal(bioPost.status, 404);
      assert.match(String(bioPost.headers["x-robots-tag"] ?? ""), noindex);

      const compartilhar = await consultar(site, "/bio-assets/compartilhar.jpg", { method: "HEAD" });
      assert.equal(compartilhar.status, 200);
      assert.match(String(compartilhar.headers["x-robots-tag"] ?? ""), noindex);
      const manifest = await consultar(site, "/bio-assets/site.webmanifest");
      assert.equal(manifest.status, 200);
      assert.match(String(manifest.headers["x-robots-tag"] ?? ""), noindex);
      const dadosManifest = JSON.parse(manifest.body);
      assert.equal(dadosManifest.start_url, "/bio");
      assert.equal(dadosManifest.scope, "/bio");

      for (const caminho of ["/bio/compartilhar.jpg", "/bio-assets/llms.txt", "/bio/llms.txt", "/%62io"]) {
        const resposta = await consultar(site, caminho);
        assert.equal(resposta.status, 404, caminho);
        assert.match(String(resposta.headers["x-robots-tag"] ?? ""), noindex, caminho);
      }

      for (const caminho of ["/me/inexistente", "/me/inexistente/qr.svg"]) {
        const resposta = await consultar(site, caminho);
        assert.equal(resposta.status, 404, caminho);
        assert.match(String(resposta.headers["x-robots-tag"] ?? ""), noindex, caminho);
      }
      for (const caminho of ["/me", "/%6de/inexistente", "/cartoes/joares"]) {
        const resposta = await consultar(site, caminho);
        assert.equal(resposta.status, 404, caminho);
        assert.match(String(resposta.headers["x-robots-tag"] ?? ""), noindex, caminho);
      }

      for (const [dominio, canonico] of [[site, producao.site], [lp, producao.landing]]) {
        const raiz = await consultar(dominio, "/");
        assert.equal(raiz.status, 200, dominio);
        const urlCanonica = raiz.body.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
        assert.equal(urlCanonica && new URL(urlCanonica).href, `${canonico}/`, dominio);
        assert.equal(metaNoindex.test(raiz.body), !indexa, dominio);
        assert.equal(noindex.test(String(raiz.headers["x-robots-tag"] ?? "")), !indexa, dominio);

        const robots = await consultar(dominio, "/robots.txt");
        const sitemap = await consultar(dominio, "/sitemap.xml");
        assert.equal(robots.status, 200);
        assert.equal(sitemap.status, 200);
        if (indexa) {
          assert.match(robots.body, /Allow: \//);
          assert.ok(robots.body.includes(`Sitemap: ${canonico}/sitemap.xml`));
          assert.ok(sitemap.body.includes(`<loc>${canonico}/</loc>`));
          assert.doesNotMatch(sitemap.body, /<loc>[^<]*(?:\/admin|\/checklist|\.pdf)/);
          assert.equal(ROTA_BIO_OU_CARTAO.test("/metodo"), false);
          for (const [, endereco] of sitemap.body.matchAll(/<loc>([^<]+)<\/loc>/g)) {
            assert.doesNotMatch(new URL(endereco).pathname, ROTA_BIO_OU_CARTAO, `${dominio} ${endereco}`);
          }
          if (dominio === lp) assert.equal(sitemap.body.match(/<loc>/g)?.length, 1);
        } else {
          assert.match(robots.body, /^Disallow: \/$/m);
          assert.doesNotMatch(sitemap.body, /<loc>/);
        }
      }

      for (const caminho of ["/admin/login", "/api/admin/leads", "/solucoes/conectividade"]) {
        assert.equal((await consultar(lp, caminho)).status, 404, caminho);
      }
      for (const caminho of ["/bio", "/bio-assets/compartilhar.jpg", "/me/inexistente"]) {
        const resposta = await consultar(lp, caminho);
        assert.equal(resposta.status, 404, caminho);
        assert.match(String(resposta.headers["x-robots-tag"] ?? ""), noindex, caminho);
      }
      for (const antigo of HOSTS_ANTIGOS) {
        for (const caminho of ["/", "/robots.txt", "/sitemap.xml"]) {
          assert.equal((await consultar(antigo, caminho)).status, 421, `${antigo}${caminho}`);
        }
      }

      const desconhecido = await consultar("desconhecido.test", "/", { headers: { "x-forwarded-host": site } });
      assert.equal(desconhecido.status, 421);
      assert.equal((await consultar("desconhecido.test", "/favicon.ico")).status, 421);
      assert.equal((await consultar(site, "/checklist")).status, 404);
      assert.equal((await consultar(lp, "/checklist")).status, 404);
      const legado = await consultar(site, "/solucoes/conectividade/?origem=legado", {
        headers: { "x-forwarded-host": lp, "x-forwarded-proto": "http" },
      });
      assert.equal(legado.status, 308);
      assert.equal(legado.headers.location, `${origens.site}/solucoes/conectividade-redes?origem=legado`);

      const llms = await consultar(site, "/llms.txt");
      assert.equal(llms.status, 200);
      assert.match(llms.body, indexa ? /^# CORZ\b/m : /^# Ambiente de homologação/m);
      assert.equal(noindex.test(String(llms.headers["x-robots-tag"] ?? "")), !indexa);
      assert.equal((await consultar(lp, "/llms.txt")).status, 404);

      /* O checklist agora só sai por e-mail: a URL antiga não pode mais
         expor o arquivo em nenhum dos dois hosts. */
      const pdfAntigo = "/checklist/corz-checklist-ciberseguranca.pdf";
      const pdfLanding = await consultar(lp, pdfAntigo, { method: "HEAD" });
      assert.equal(pdfLanding.status, 404);
      assert.match(String(pdfLanding.headers["x-robots-tag"] ?? ""), noindex);
      assert.equal((await consultar(site, pdfAntigo)).status, 404);
      const material = await consultar(site, "/materiais/corz-custo-da-hora-parada.pdf", { method: "HEAD" });
      assert.equal(material.status, 404);
      assert.match(String(material.headers["x-robots-tag"] ?? ""), noindex);
      if (process.env.DATABASE_URL) {
        const catalogo = await consultar(site, "/materiais");
        assert.equal(catalogo.status, 200);
        assert.equal(noindex.test(String(catalogo.headers["x-robots-tag"] ?? "")), !indexa);
      }
      assert.equal((await consultar(lp, "/lp/capa-checklist.jpg", { method: "HEAD" })).status, 200);
      const envio = await consultar(lp, "/api/leads", {
        method: "POST",
        headers: { origin: origens.landing, "content-type": "application/json" },
        body: "{}",
      });
      assert.equal(envio.status, 422);
      assert.equal((await consultar(lp, "/api/leads")).status, 404);

      for (const caminho of ["/admin/login", "/admin/legado-desativado", "/api/admin/legado-desativado"]) {
        const admin = await consultar(site, caminho);
        assert.equal(admin.status, caminho === "/admin/login" ? 200 : 404);
        assert.match(String(admin.headers["x-robots-tag"] ?? ""), noindex);
        assert.match(admin.headers["cache-control"] ?? "", /\bno-store\b/);
        if (caminho === "/admin/login") {
          const nonce = String(admin.headers["content-security-policy"]).match(/'nonce-([^']+)'/)?.[1];
          assert.ok(nonce, "nonce no CSP do painel");
          assert.ok(admin.body.includes(`<script nonce="${nonce}">try{var r=document.documentElement;`));
        }
      }
    });
  }
});
