import { createHash, randomBytes, randomUUID } from "node:crypto";
import { unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { MATERIAL_SEMENTE } from "../../src/conteudo/materiais";
import { validarBancoDeTeste } from "../integration/banco-teste";

const origem = "http://127.0.0.1:3015";
const legado = "/materiais/corz-custo-da-hora-parada.pdf";

test("o catálogo protege o PDF e libera o mesmo link após confirmar a captura e o aviso", async ({ page, request }) => {
  const usuario = randomUUID();
  const slug = `material-${usuario}`;
  const titulo = `Guia de teste ${usuario}`;
  const email = `${slug}@example.test`;
  const tokenSessao = randomBytes(32).toString("base64url");
  const csrf = randomBytes(24).toString("base64url");
  const hash = (valor: string) => createHash("sha256").update(valor).digest("hex");
  const sql = postgres(validarBancoDeTeste(process.env.CORZ_TESTE_DATABASE_URL), { max: 1 });
  const chaves: string[] = [];
  const downloads: string[] = [];
  page.on("download", (download) => downloads.push(download.url()));
  await page.route("**/api/leads", async (route) => {
    chaves.push(route.request().headers()["idempotency-key"] ?? "");
    if (chaves.length === 1) {
      await route.fulfill({ status: 503, json: { ok: false } });
    } else {
      await route.continue();
    }
  });

  try {
    await sql`insert into usuarios (id, nome, email, senha_hash, cargo_painel, dois_fatores, segredo_2fa)
      values (${usuario}, 'Editor de teste', ${`editor-${usuario}@example.test`}, 'fixture', 'conteudo', true, 'fixture')`;
    await sql`insert into sessoes (id, usuario_id, token_hash, csrf_hash, confirmada_em, expira_em)
      values (${randomUUID()}, ${usuario}, ${hash(tokenSessao)}, ${hash(csrf)}, now(), now() + interval '1 hour')`;
    await page.context().addCookies([
      { url: origem, name: "corz_sessao", value: tokenSessao },
      { url: origem, name: "corz_csrf", value: csrf },
    ]);
    expect((await request.post("/api/admin/materiais")).status()).toBe(401);
    await page.goto("/admin/materiais/novo");
    await page.getByLabel("Título").fill(titulo);
    await page.getByLabel("Endereço (slug)").fill(slug);
    await page.getByLabel("Descrição").fill("Um guia de teste do catálogo.");
    await page.getByLabel("Status").selectOption("PUBLICADO");
    await page.getByLabel("Arquivo PDF").setInputFiles(resolve("src/conteudo/seed-materiais", MATERIAL_SEMENTE.arquivo));
    await page.getByLabel("Capa", { exact: true }).setInputFiles(resolve("src/conteudo/seed-materiais", MATERIAL_SEMENTE.capa));
    const materialSalvo = page.waitForResponse((r) => r.url().endsWith("/api/admin/materiais"));
    await page.getByRole("button", { name: "Salvar material" }).click();
    const respostaMaterial = await materialSalvo;
    expect(respostaMaterial.status(), await respostaMaterial.text()).toBe(201);
    await expect(page).toHaveURL(/\/admin\/materiais\/(?!novo)[a-zA-Z0-9_-]+$/);

    await page.goto("/materiais");
    expect((await request.get(legado, { maxRedirects: 0 })).status()).toBe(404);
    const [material] = await sql`select arquivo_id from materiais where slug = ${slug}`;
    expect((await request.get(`/api/midias/${material.arquivo_id}`)).status()).toBe(404);
    await expect(page.getByRole("heading", { name: /Materiais para quem cuida/ })).toBeVisible();
    await page.locator("article").filter({ hasText: titulo }).getByRole("button", { name: "Receba o material" }).click();
    const janela = page.getByRole("dialog", { name: titulo });
    await expect(janela).toBeVisible();

    await janela.getByLabel("Nome", { exact: true }).fill("Pessoa de Teste");
    await janela.getByLabel("E-mail de trabalho").fill(email);
    await janela.getByLabel("Empresa").fill("Empresa de Teste");
    await janela.getByLabel("Cargo").fill("Gerente de TI");
    await janela.getByLabel("Número de unidades").selectOption("6 a 20");
    const enviar = janela.getByRole("button", { name: "Receba o material" });
    await enviar.click();
    await expect(janela.getByRole("alert")).toBeVisible();
    expect(chaves).toHaveLength(0);

    await janela.getByRole("checkbox").check();
    await enviar.click();
    await expect(janela.getByRole("alert")).toContainText("Não foi possível confirmar");
    await expect(janela.getByLabel("E-mail de trabalho")).toHaveValue(email);
    expect(downloads).toHaveLength(0);

    const sucesso = page.waitForResponse((r) => r.url().endsWith("/api/leads"));
    const baixar = page.waitForEvent("download");
    await enviar.click();
    const resposta = await sucesso;
    expect(resposta.status()).toBe(201);
    const corpo = await resposta.json();
    const download = await baixar;
    expect(download.url()).toBe(`${origem}${corpo.download}`);
    expect(download.suggestedFilename()).toBe("corz-custo-da-hora-parada.pdf");
    expect(await download.failure()).toBeNull();
    expect(chaves[1]).toBe(chaves[0]);
    await expect(janela.getByRole("heading", { name: "Seu PDF está liberado" })).toBeVisible();

    const repetir = await request.post("/api/leads", {
      headers: { origin: origem, "idempotency-key": chaves[0]! },
      data: resposta.request().postDataJSON(),
    });
    expect(repetir.status()).toBe(200);
    expect(await repetir.json()).toEqual(corpo);

    const [lead] = await sql`select id, origem, material_slug, unidades, aceite_em from leads where email = ${email}`;
    expect(lead).toMatchObject({ id: corpo.id, origem: "MATERIAL", material_slug: slug, unidades: "6 a 20", aceite_em: expect.any(Date) });
    const [aviso] = await sql`select aviso from notificacoes where chave = ${`material:${corpo.id}`}`;
    expect(aviso?.aviso?.para).toBe(email);
    expect(aviso?.aviso?.campos[0]?.href).toBe(download.url());

    const link = new URL(corpo.download, origem);
    const token = link.searchParams.get("token");
    link.searchParams.set("token", `${token}f`);
    expect((await request.get(link.href)).status()).toBe(404);
    link.searchParams.set("token", token!);
    const pdf = await request.get(link.href);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["cache-control"]).toMatch(/no-store/);
    expect(pdf.headers()["x-robots-tag"]).toMatch(/noindex/);

    await sql`update resgates_materiais set expira_em = now() - interval '1 second' where lead_id = ${corpo.id}`;
    expect((await request.get(link.href)).status()).toBe(404);
  } finally {
    try {
      await sql`delete from notificacoes where chave in (
        select 'material:' || id from leads where email = ${email}
        union all select 'material-equipe:' || id from leads where email = ${email}
      )`;
      await sql`delete from leads where email = ${email}`;
      await sql`delete from logs_auditoria where usuario_id = ${usuario}`;
      await sql`delete from materiais where slug = ${slug}`;
      const midias = await sql`delete from midias where enviado_por = ${usuario} returning chave, visibilidade`;
      await sql`delete from usuarios where id = ${usuario}`;
      for (const { chave, visibilidade } of midias) {
        if (/^[0-9a-f-]{36}$/.test(chave) && ["publica", "privada"].includes(visibilidade)) {
          await unlink(resolve("var/midia-teste", visibilidade, chave));
        }
      }
    } finally {
      await sql.end();
    }
  }
});
