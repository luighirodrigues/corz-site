import { expect, test } from "@playwright/test";
import { hash } from "@node-rs/argon2";
import { unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { generate } from "otplib";
import postgres from "postgres";
import QRCode from "qrcode";
import { origemOficial } from "../../src/lib/dominios";
import { validarBancoDeTeste } from "../integration/banco-teste";

test("publica cartão por slug, mantém edições privadas e preserva o endereço ao desativar", async ({ page, context, baseURL }) => {
  const sql = postgres(validarBancoDeTeste(process.env.CORZ_TESTE_DATABASE_URL), { max: 1 });
  const id = crypto.randomUUID();
  const slug = "cartao-teste-" + id.slice(0, 8);
  const email = slug + "@example.test";
  const senha = "Senha de teste para cartões! 2026";
  const urlLocal = new URL("/me/" + slug, baseURL).href;
  const urlPublica = origemOficial("site") + "/me/" + slug;
  const publica = await context.newPage();
  const recurso = (caminho: string) => page.request.get("/me/" + slug + caminho, { maxRedirects: 0 });
  let fotoId: string | null = null;

  try {
    await sql`insert into usuarios (id, nome, email, senha_hash, cargo_painel) values (${id}, 'Gerente de teste', ${email}, ${await hash(senha)}, 'gerente')`;
    const login = await page.request.post("/api/admin/sessao", { data: { email, senha } });
    expect(login.status()).toBe(200);
    const csrf = async () => (await context.cookies()).find(({ name }) => name === "corz_csrf")?.value ?? "";
    const inicio = await page.request.post("/api/admin/2fa", { data: { acao: "iniciar" }, headers: { "x-corz-csrf": await csrf() } });
    expect(inicio.status()).toBe(200);
    const { segredo } = await inicio.json();
    const confirmacao = await page.request.post("/api/admin/2fa", {
      data: { acao: "confirmar", codigo: await generate({ secret: segredo }) },
      headers: { "x-corz-csrf": await csrf() },
    });
    expect(confirmacao.status()).toBe(200);

    await page.goto("/admin/cartoes");
    await page.getByRole("link", { name: "Novo cartão" }).click();
    await page.getByLabel("Nome", { exact: true }).fill("Pessoa de teste");
    await page.getByLabel("Cargo", { exact: true }).fill("Gerente de teste");
    await page.getByLabel("Slug", { exact: true }).fill(slug);
    await page.getByLabel("E-mail", { exact: true }).fill("contato@example.test");
    await page.getByLabel("Foto", { exact: true }).setInputFiles("scripts/assets/cartoes/modelo.jpg");
    await expect(page.getByRole("status")).toContainText("Foto carregada.");
    const foto = await page.locator('img[src^="/api/admin/cartoes/foto?id="]').first().getAttribute("src");
    fotoId = new URL(foto!, baseURL).searchParams.get("id");
    expect(fotoId).toMatch(/^[0-9a-f-]{36}$/);
    expect((await page.request.get(foto!)).status()).toBe(200);
    expect((await page.request.get("/api/midias/" + fotoId)).status()).toBe(404);
    await page.getByRole("button", { name: "Salvar rascunho" }).click();
    await page.waitForURL("**/admin/cartoes/" + slug);

    expect((await publica.goto(urlLocal))?.status()).toBe(404);
    expect((await recurso("/vcard")).status()).toBe(404);
    expect((await recurso("/foto")).status()).toBe(404);
    await page.getByRole("button", { name: "Publicar cartão" }).click();
    await expect(page.getByRole("status")).toHaveText("Cartão publicado.");
    await expect(page.getByRole("link", { name: "Abrir endereço público" })).toHaveAttribute("href", urlPublica);
    const resposta = await publica.goto(urlLocal);
    expect(resposta?.status()).toBe(200);
    expect(resposta?.headers()["x-robots-tag"]).toContain("noindex");
    const fotoPublica = await recurso("/foto");
    expect(fotoPublica.status()).toBe(200);
    expect(fotoPublica.headers()["content-type"]).toContain("image/webp");
    await expect(publica.getByRole("heading", { name: "Pessoa de teste" })).toBeVisible();
    await expect(publica.locator('link[rel="canonical"]')).toHaveAttribute("href", urlPublica);
    await expect(publica.getByRole("link", { name: "Salvar contato" })).toHaveAttribute("href", "/me/" + slug + "/vcard");
    await expect(page.getByLabel("Slug", { exact: true })).toHaveAttribute("readonly", "");

    const qr = await recurso("/qr.svg");
    expect(qr.headers()["content-type"]).toContain("image/svg+xml");
    expect(qr.headers()["x-robots-tag"]).toContain("noindex");
    expect(await qr.text()).toBe(await QRCode.toString(urlPublica, { type: "svg", errorCorrectionLevel: "M", width: 1024, margin: 4 }));
    const png = await recurso("/qr.png");
    expect((await png.body()).toString("hex", 0, 8)).toBe("89504e470d0a1a0a");
    const vcard = await recurso("/vcard");
    expect(vcard.headers()["content-disposition"]).toContain(slug + ".vcf");
    const textoVcard = await vcard.text();
    expect(textoVcard).toContain("EMAIL;TYPE=WORK:contato@example.test");
    expect(textoVcard).toContain("URL:" + urlPublica);
    const zip = await page.request.get("/api/admin/cartoes/" + slug + "/cartao.zip");
    expect(zip.headers()["content-type"]).toContain("application/zip");
    expect((await zip.body()).readUInt32LE(0)).toBe(0x04034b50);

    await page.getByLabel("Nome", { exact: true }).fill("Alteração privada");
    await page.getByRole("button", { name: "Salvar rascunho" }).click();
    await expect(page.getByRole("status")).toHaveText("Rascunho salvo.");
    await publica.reload();
    await expect(publica.getByRole("heading", { name: "Pessoa de teste" })).toBeVisible();
    await page.getByRole("button", { name: "Publicar alterações" }).click();
    await expect(page.getByRole("status")).toHaveText("Cartão publicado.");
    await publica.reload();
    await expect(publica.getByRole("heading", { name: "Alteração privada" })).toBeVisible();

    await page.getByRole("button", { name: "Desativar cartão" }).click();
    await expect(page.getByRole("status")).toHaveText("Cartão desativado.");
    for (const caminho of ["", "/vcard", "/qr.svg", "/qr.png", "/foto"]) {
      const desativado = await recurso(caminho);
      expect(desativado.status()).toBe(307);
      expect(desativado.headers().location).toBe(origemOficial("site") + "/");
      expect(desativado.headers()["x-robots-tag"]).toContain("noindex");
    }
  } finally {
    await publica.close();
    await sql.begin(async (tx) => {
      await tx`delete from configuracoes where chave = ${"cartoes." + slug}`;
      await tx`delete from logs_auditoria where usuario_id = ${id}`;
      await tx`delete from midias where enviado_por = ${id}`;
      await tx`delete from usuarios where id = ${id}`;
      await tx`delete from tentativas_login where email = ${email}`;
    });
    await sql.end();
    if (fotoId && /^[0-9a-f-]{36}$/.test(fotoId)) await unlink(resolve("var/midia-teste/publica", fotoId)).catch(() => {});
  }
});
