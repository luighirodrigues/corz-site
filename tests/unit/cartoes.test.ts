import assert from "node:assert/strict";
import test from "node:test";
import { inflateRawSync } from "node:zlib";
import { esquemaSlugCartao, telefoneCartao, gerarVCard, criarZip, urlCartao, type DadosCartao } from "../../src/lib/cartoes";
import { gerarZipCartao } from "../../src/lib/cartao-zip";

const contato: DadosCartao = {
  nome: "Joares Rodrigues", cargo: "Diretor de Negócios", empresa: "CORZ Tecnologia",
  fotoId: null, celular: "(53) 99992-8300", telefoneFixo: "", email: "joares@corz.com.br",
  endereco: "Av. Dom Joaquim, 1014", mapa: "", site: "https://corz.com.br",
  mensagemWhatsapp: "", links: [], exibirVcard: true,
  wifi: { rede: "", senha: "", seguranca: "WPA" }, pix: { chave: "", nome: "", cidade: "" },
};

test("reserva caminhos internos e aceita slugs canônicos", () => {
  assert.equal(esquemaSlugCartao.safeParse("joares-rodrigues").success, true);
  for (const slug of ["admin", "bio", "cartoes", "checklist", "lp", "marca", "me", "Álvaro", "foo//bar", "a--b"]) {
    assert.equal(esquemaSlugCartao.safeParse(slug).success, false, slug);
  }
});

test("gera URL pública do cartão no domínio principal", () => {
  assert.equal(urlCartao("joares"), "https://corz.com.br/me/joares");
});

test("gera vCard com número internacional, campos escapados e linhas UTF-8 dobradas", () => {
  const vcard = gerarVCard({ ...contato, cargo: "á".repeat(70), email: "", endereco: "Rua A, 10; sala 2" }, "https://corz.com.br/me/joares");
  assert.equal(telefoneCartao("+351 912 345 678"), "+351912345678");
  assert.match(vcard, /TEL;TYPE=CELL:\+5553999928300\r\n/);
  assert.ok(vcard.includes("Rua A\\, 10\\; sala 2"));
  assert.match(vcard, /URL:https:\/\/corz\.com\.br\/me\/joares\r\n/);
  assert.ok(vcard.split("\r\n").every((linha) => Buffer.byteLength(linha) <= 75));
  assert.match(vcard, /END:VCARD\r\n$/);
});

test("emite cabeçalhos ZIP e preserva nomes de arquivos ocultos", () => {
  const zip = criarZip({ ".htaccess": "conteúdo", "index.html": "<html></html>" });
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50);
  assert.equal(zip.readUInt16LE(zip.length - 12), 2);
  assert.ok(zip.includes(".htaccess"));
});

test("empacota página estática, QR, vCard e proteção contra indexação", async () => {
  const zip = await gerarZipCartao("joares", { ...contato, nome: '<Joares "CORZ">' });
  const arquivos = new Map<string, Buffer>();
  for (let offset = 0; zip.readUInt32LE(offset) === 0x04034b50;) {
    const tamanho = zip.readUInt32LE(offset + 18);
    const tamanhoNome = zip.readUInt16LE(offset + 26);
    const nome = zip.toString("utf8", offset + 30, offset + 30 + tamanhoNome);
    const inicio = offset + 30 + tamanhoNome;
    arquivos.set(nome, inflateRawSync(zip.subarray(inicio, inicio + tamanho)));
    offset = inicio + tamanho;
  }
  assert.match(arquivos.get("index.html")!.toString(), /&lt;Joares &quot;CORZ&quot;&gt;/);
  assert.match(arquivos.get("index.html")!.toString(), /<link rel="canonical" href="https:\/\/corz\.com\.br\/me\/joares">/);
  assert.match(arquivos.get("index.html")!.toString(), /noindex, nofollow/);
  assert.match(arquivos.get(".htaccess")!.toString(), /Header set X-Robots-Tag "noindex/);
  assert.match(arquivos.get("_headers")!.toString(), /X-Robots-Tag: noindex/);
  assert.match(arquivos.get("robots.txt")!.toString(), /User-agent: GPTBot[\s\S]+Disallow: \/\s+User-agent: \*\s+Allow: \//);
  assert.match(arquivos.get("contato.vcf")!.toString(), /BEGIN:VCARD/);
  assert.match(arquivos.get("contato.vcf")!.toString(), /URL:https:\/\/corz\.com\.br\/me\/joares\r\n/);
  assert.match(arquivos.get("qr.svg")!.toString(), /^<svg /);
  assert.equal(arquivos.get("qr.png")!.toString("hex", 0, 8), "89504e470d0a1a0a");
  assert.ok(arquivos.has("logo.svg"));
  assert.ok(arquivos.has("cartao.css"));
});
