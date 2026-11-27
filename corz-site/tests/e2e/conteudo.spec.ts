import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import postgres from "postgres";

test("o editor publica sem material, posiciona o bloco vinculado e agenda outro artigo", async ({ page }) => {
  const sql = postgres(process.env.CORZ_TESTE_DATABASE_URL!, { max: 1 });
  const usuario = randomUUID();
  const sessao = randomUUID();
  const arquivo = randomUUID();
  const capa = randomUUID();
  const material = randomUUID();
  const token = randomBytes(32).toString("base64url");
  const csrf = randomBytes(24).toString("base64url");
  const hash = (valor: string) => createHash("sha256").update(valor).digest("hex");
  const slug = `editorial-${usuario}`;
  const slugAgendado = `agendado-${usuario}`;
  const titulo = `Artigo editorial ${usuario}`;
  const email = `material-${usuario}@example.test`;
  const pdf = Buffer.from("%PDF-1.7\n%fixture editorial\n%%EOF");
  const pasta = resolve("var/midia-teste/privada");
  const caminho = resolve(pasta, arquivo);
  try {
    await sql`insert into usuarios (id,nome,email,senha_hash,cargo_painel,dois_fatores,segredo_2fa)
      values (${usuario}, 'Editor de teste', ${`${usuario}@example.test`}, 'fixture', 'conteudo', true, 'fixture')`;
    await sql`insert into sessoes (id,usuario_id,token_hash,csrf_hash,confirmada_em,expira_em)
      values (${sessao}, ${usuario}, ${hash(token)}, ${hash(csrf)}, now(), now() + interval '1 hour')`;
    await page.context().addCookies([
      { url: "http://127.0.0.1:3015", name: "corz_sessao", value: token },
      { url: "http://127.0.0.1:3015", name: "corz_csrf", value: csrf },
    ]);
    const headers = { "x-corz-csrf": csrf };
    const dados = {
      titulo, slug, resumo: "Resumo editorial de teste para o ecossistema da CORZ.",
      conteudo: "<p>Parágrafo antes do material.</p><p>Parágrafo depois do material.</p>",
      status: "EM_REVISAO",
    };
    const rascunho = await page.request.post("/api/admin/artigos", { headers, data: dados });
    expect(rascunho.status()).toBe(201);
    const { id } = await rascunho.json() as { id: string };
    expect((await page.request.get(`/blog/${slug}`)).status()).toBe(404);
    const publicado = await page.request.put("/api/admin/artigos", { headers, data: { ...dados, id, status: "PUBLICADO" } });
    expect(publicado.status()).toBe(200);
    await page.goto(`/blog/${slug}`);
    await expect(page.getByRole("heading", { name: titulo })).toBeVisible();
    await expect(page.getByRole("button", { name: "Receba o material" })).toHaveCount(0);

    await mkdir(pasta, { recursive: true });
    await writeFile(caminho, pdf, { flag: "wx" });
    await sql`insert into midias (id, chave, url, nome, mime, tamanho, visibilidade)
      values (${arquivo}, ${arquivo}, '', 'teste.pdf', 'application/pdf', ${pdf.length}, 'privada'),
      (${capa}, ${capa}, '/marca/corz-horizontal-cor.svg', 'capa.webp', 'image/webp', 1, 'publica')`;
    await sql`insert into materiais (id, slug, titulo, descricao, tipo, paginas, status, arquivo_id, capa_id)
      values (${material}, ${`material-${usuario}`}, 'Guia editorial', 'Guia de integração.', 'Guia', 1, 'PUBLICADO', ${arquivo}, ${capa})`;
    await page.goto(`/admin/artigos/${id}`);
    await page.getByLabel("Material vinculado").selectOption(material);
    const campo = page.getByRole("textbox", { name: "Conteúdo do artigo" });
    await campo.evaluate((el) => {
      el.focus();
      const selecao = window.getSelection()!;
      const cursor = document.createRange();
      cursor.setStartBefore(el.querySelector("p:nth-child(2)")!);
      cursor.collapse(true);
      selecao.removeAllRanges();
      selecao.addRange(cursor);
    });
    await page.getByRole("button", { name: "Inserir bloco de material" }).click();
    await expect(campo.locator("#material-download")).toHaveCount(1);
    const salvo = page.waitForResponse((res) => res.url().endsWith("/api/admin/artigos") && res.request().method() === "PUT");
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    expect((await salvo).status()).toBe(200);
    await page.goto(`/blog/${slug}`);
    const bloco = page.locator("aside[aria-label='Material: Guia editorial']");
    await expect(bloco).toBeVisible();
    expect(await bloco.evaluate((el) => [
      el.parentElement?.previousElementSibling?.textContent?.trim(),
      el.parentElement?.nextElementSibling?.textContent?.trim(),
    ])).toEqual(["Parágrafo antes do material.", "Parágrafo depois do material."]);

    await page.goto("/materiais");
    const materialNoCatalogo = page.locator("article").filter({ hasText: "Guia editorial" });
    await materialNoCatalogo.getByRole("button", { name: "Baixar o PDF" }).click();
    const modal = page.getByRole("dialog", { name: "Guia editorial" });
    await modal.getByLabel("Nome", { exact: true }).fill("Pessoa de teste");
    await modal.getByLabel("E-mail de trabalho").fill(email);
    await modal.getByLabel("Empresa").fill("Empresa de teste");
    await modal.getByLabel("Cargo").fill("Coordenação");
    await modal.getByLabel("Número de unidades").selectOption("6 a 20");
    await modal.getByRole("checkbox").check();
    await page.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.98" });
    const lead = page.waitForResponse((res) => res.url().endsWith("/api/leads") && res.request().method() === "POST");
    await modal.getByRole("button", { name: "Baixar o PDF" }).click();
    const respostaLead = await lead;
    expect(respostaLead.status()).toBe(201);
    const liberado = await respostaLead.json() as { id: string; download: string };
    const download = await page.request.get(liberado.download);
    expect(download.status()).toBe(200);
    expect(await download.body()).toEqual(pdf);
    const [resgate] = await sql`select material_id from resgates_materiais where lead_id = ${liberado.id}`;
    expect(resgate?.material_id).toBe(material);

    const agendado = await page.request.post("/api/admin/artigos", {
      headers, data: { ...dados, titulo: "Segundo artigo agendado", slug: slugAgendado,
        status: "AGENDADO", agendadoPara: new Date(Date.now() + 600_000).toISOString() },
    });
    expect(agendado.status()).toBe(201);
    expect((await page.request.get(`/blog/${slugAgendado}`)).status()).toBe(404);
    await sql`update artigos set agendado_para = now() - interval '1 minute' where slug = ${slugAgendado}`;
    const cron = await page.request.get("/api/cron/publicar", {
      headers: { Authorization: "Bearer credencial-de-cron-apenas-dos-testes" },
    });
    expect(cron.status()).toBe(200);
    expect((await page.request.get(`/blog/${slugAgendado}`)).status()).toBe(200);
  } finally {
    await sql`delete from notificacoes where chave in (
      select 'material:' || id from leads where email = ${email}
      union all select 'material-equipe:' || id from leads where email = ${email}
    )`;
    await sql`delete from leads where email = ${email}`;
    await sql`delete from logs_auditoria where usuario_id = ${usuario} or entidade_id in (
      select id from artigos where slug in (${slug},${slugAgendado})
    )`;
    await sql`delete from artigos where slug in (${slug},${slugAgendado})`;
    await sql`delete from materiais where id = ${material}`;
    await sql`delete from midias where id in (${arquivo}, ${capa})`;
    await sql`delete from usuarios where id = ${usuario}`;
    await unlink(caminho).catch(() => {});
    await sql.end();
  }
});
