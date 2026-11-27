import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  atalhosCartao, criarZip, fotoCartao, gerarQrCartao, gerarVCard, qrWifiCartao, ROBOTS_CARTAO, urlCartao, type DadosCartao,
} from "@/lib/cartoes";
import { origensPublicas } from "@/lib/dominios";

const entidades: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const html = (texto: string) => texto.replace(/[&<>"']/g, (caractere) => entidades[caractere]);

const CSS = [
  "*{box-sizing:border-box}body{margin:0;min-height:100svh;background:radial-gradient(ellipse at 50% -25%,#252273,#07062c 72%);color:#f3f5fd;font:1rem system-ui,sans-serif;padding:clamp(1rem,5vw,3rem) 1rem}",
  "main{margin:auto;max-width:30rem;border:1px solid #38366d;border-radius:1.75rem;background:#0b0a32;padding:1.4rem 1.2rem;text-align:center}h1{margin:.75rem 0 .2rem;line-height:1.05;font-size:clamp(1.8rem,7vw,2.7rem);letter-spacing:-.045em;overflow-wrap:anywhere}p{margin:.4rem 0;color:#d7d9f1}",
  ".foto{display:block;margin:1.35rem auto 0;width:136px;height:136px;object-fit:cover;border-radius:50%;border:2px solid #8c80ff;padding:3px}.acoes,.links{display:grid;gap:.5rem;margin:.8rem 0}.acoes{grid-template-columns:repeat(2,minmax(0,1fr))}",
  "a{color:#f3f5fd}nav a,details,.salvar{padding:.75rem;border:1px solid #3b396e;border-radius:.75rem;background:#171544;text-decoration:none}nav a:hover{background:#242259}.salvar{display:block;background:#624cff;color:#fff;font-weight:750;margin-top:1rem}address{color:#c6c7e5;margin:1rem 0;font-size:.85rem;font-style:normal}summary{cursor:pointer}details{margin:.65rem 0}code{overflow-wrap:anywhere}",
  "footer{margin-top:1.2rem;border-top:1px solid #38366d;padding-top:.9rem;color:#c6c7e5;font-size:.85rem}.qr{display:none;margin:1rem auto;width:124px;border-radius:.7rem}@media(min-width:768px){.qr{display:block}}a:focus-visible,summary:focus-visible{outline:2px solid #e0dcff;outline-offset:3px}",
].join("\n");

const ROBOTS = [
  ..."GPTBot CCBot ClaudeBot anthropic-ai PerplexityBot Google-Extended Applebot-Extended Bytespider Amazonbot meta-externalagent".split(" ").map((nome) => "User-agent: " + nome),
  "Disallow: /", "", "User-agent: *", "Allow: /", "",
].join("\n");

export async function gerarZipCartao(slug: string, dados: DadosCartao) {
  const url = urlCartao(slug);
  const [svg, png, foto, logo, wifi] = await Promise.all([
    gerarQrCartao(url, "svg"), gerarQrCartao(url, "png"), dados.fotoId ? fotoCartao(dados.fotoId) : null,
    readFile(join(process.cwd(), "public/marca/corz-horizontal-branco.svg")),
    dados.wifi.rede ? qrWifiCartao(dados.wifi) : null,
  ]);
  const links = (lista: DadosCartao["links"]) => lista.map(({ titulo, endereco }) =>
    '<a href="' + html(endereco) + '">' + html(titulo) + "</a>").join("");
  const titulo = html(dados.nome + " | " + dados.empresa);
  const descricao = html([dados.cargo, dados.empresa].filter(Boolean).join(" · "));
  const site = html(dados.site || origensPublicas().site.href);
  const fotoNome = foto ? "foto." + ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }[foto.mime] || "webp") : null;
  const pagina = [
    '<!doctype html><html lang="pt-BR"><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="' + ROBOTS_CARTAO + '">',
    '<link rel="canonical" href="' + html(url) + '">',
    '<meta property="og:type" content="profile"><meta property="og:title" content="' + titulo + '">',
    '<meta property="og:description" content="' + descricao + '"><meta property="og:url" content="' + html(url) + '">',
    fotoNome && '<meta property="og:image" content="' + html(url) + '/foto">',
    "<title>" + titulo + '</title><link rel="stylesheet" href="cartao.css"><main>',
    '<header><a href="' + site + '"><img src="logo.svg" width="112" height="24" alt="CORZ"></a></header>',
    fotoNome && '<img class="foto" src="' + fotoNome + '" alt="">',
    "<h1>" + html(dados.nome) + "</h1>",
    dados.cargo && "<p>" + html(dados.cargo) + "</p>",
    "<p>" + html(dados.empresa) + "</p>",
    dados.exibirVcard && '<a class="salvar" download href="contato.vcf">Salvar contato</a>',
    '<nav class="acoes" aria-label="Contato">' + links(atalhosCartao(dados)) + "</nav>",
    dados.endereco && "<address>" + html(dados.endereco) + "</address>",
    dados.links.length > 0 && '<nav class="links" aria-label="Links">' + links(dados.links) + "</nav>",
    wifi && '<details><summary>Wi-Fi para visitantes</summary><p>' + html(dados.wifi.rede) + '</p><img src="wifi.png" alt="QR code para conectar ao Wi-Fi" width="164" height="164"></details>',
    dados.pix.chave && "<details><summary>Chave Pix</summary><p>" + html([dados.pix.nome, dados.pix.cidade].filter(Boolean).join(" · ")) + "</p><p><code>" + html(dados.pix.chave) + "</code></p></details>",
    '<img class="qr" src="qr.svg" alt="QR code do cartão"><footer><a href="' + html(url) + '">Abrir cartão digital</a></footer>',
    "</main></html>",
  ].filter(Boolean).join("\n");
  return criarZip({
    "index.html": pagina, "cartao.css": CSS, "logo.svg": logo,
    "qr.svg": svg, "qr.png": png, "contato.vcf": gerarVCard(dados, url),
    ...(foto && fotoNome ? { [fotoNome]: foto.bytes } : {}),
    ...(wifi ? { "wifi.png": wifi } : {}),
    ".htaccess": '<IfModule mod_headers.c>\n  Header set X-Robots-Tag "' + ROBOTS_CARTAO + '"\n</IfModule>\n',
    "_headers": "/*\n  X-Robots-Tag: " + ROBOTS_CARTAO + "\n",
    "robots.txt": ROBOTS,
  });
}
