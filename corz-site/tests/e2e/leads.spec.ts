import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { validarBancoDeTeste } from "../integration/banco-teste";

const origem = "http://lp.localhost:3015";
const host = new URL(origem).host;
const api = `${origem}/api/leads`;
const arquivo = "corz-checklist-ciberseguranca.pdf";
const pdf = `/checklist/${arquivo}`;

test("a landing mantém a tarja do título dentro da coluna no celular e os fundos da referência", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto(origem);
  await page.evaluate(() => document.fonts.ready);
  const titulo = page.getByRole("heading", { level: 1 });
  const tarja = titulo.locator("span", { hasText: "cibersegurança CORZ" });
  await expect.poll(async () => {
    const faixa = await tarja.boundingBox();
    const coluna = await titulo.boundingBox();
    return faixa && coluna ? faixa.width - coluna.width : Infinity;
  }).toBeLessThanOrEqual(1);
  await expect(page.locator(".corz-landing section > canvas.luz-marca")).toHaveCount(2);
});

test("a landing libera o PDF após gravar o aceite e reaproveita a chave ao reenviar", async ({ page, request }) => {
  const sql = postgres(validarBancoDeTeste(process.env.CORZ_TESTE_DATABASE_URL), { max: 1 });
  const email = `checklist-${randomUUID()}@example.test`;
  const utm = { source: "newsletter", medium: "email", campaign: "checklist" };
  const destino = new URL(origem);
  for (const [campo, valor] of Object.entries(utm)) destino.searchParams.set(`utm_${campo}`, valor);

  const chaves: string[] = [];
  const downloads: string[] = [];
  page.on("download", (download) => downloads.push(download.url()));
  await page.route(api, async (route) => {
    chaves.push(route.request().headers()["idempotency-key"] ?? "");
    if (chaves.length === 1) {
      await route.fulfill({
        status: 503,
        json: { ok: false, erro: "Gravação temporariamente indisponível." },
      });
      return;
    }
    await route.continue();
  });

  try {
    await page.goto(destino.href);
    const formulario = page.getByRole("form", { name: /Baixe o checklist/ });
    const enviar = formulario.getByRole("button", { name: "Baixar o checklist em PDF" });
    const aceite = formulario.getByRole("checkbox");
    const unidades = formulario.getByLabel("Número de unidades");
    const campos = [
      [formulario.getByLabel("Nome", { exact: true }), "Pessoa de Teste"],
      [formulario.getByLabel("E-mail de trabalho"), email],
      [formulario.getByLabel("Empresa"), "Empresa de Teste"],
      [formulario.getByLabel("Cargo"), "Gerente de TI"],
      [formulario.getByLabel(/Telefone/), "53999112233"],
    ] as const;
    for (const [campo, valor] of campos) await campo.fill(valor);
    await unidades.selectOption("6 a 20");

    await enviar.click();
    await expect(formulario.getByRole("alert")).toContainText("Preencha os campos marcados");
    await expect(aceite).toHaveAttribute("aria-invalid", "true");
    expect(chaves).toHaveLength(0);

    await aceite.check();
    const falha = page.waitForResponse((resposta) => resposta.url() === api);
    await enviar.click();
    expect((await falha).status()).toBe(503);
    await expect(formulario.getByRole("alert")).toContainText("Não foi possível confirmar o envio");
    await expect(page.getByRole("link", { name: "Baixar o PDF de novo" })).toHaveCount(0);
    for (const [campo, valor] of campos) await expect(campo).toHaveValue(valor);
    await expect(unidades).toHaveValue("6 a 20");
    await expect(aceite).toBeChecked();
    await expect(enviar).toBeEnabled();
    expect(downloads).toHaveLength(0);
    expect(await sql`select id from leads where email = ${email}`).toHaveLength(0);

    const resposta = page.waitForResponse((recebida) => recebida.url() === api);
    const baixar = page.waitForEvent("download");
    await enviar.click();
    const gravacao = await resposta;
    expect(gravacao.status()).toBe(201);
    const confirmacao = await gravacao.json();
    expect(confirmacao).toMatchObject({ ok: true, id: expect.any(String), download: pdf });
    const download = await baixar;
    expect(download.url()).toBe(`${origem}${pdf}`);
    expect(download.suggestedFilename()).toBe(arquivo);
    expect(await download.failure()).toBeNull();
    await expect(page.getByRole("status").getByRole("heading", { name: "O download começou" })).toBeVisible();
    expect(downloads).toEqual([`${origem}${pdf}`]);
    expect(chaves).toHaveLength(2);
    expect(chaves[0]).toMatch(/^[a-f0-9-]{36}$/);
    expect(chaves[1]).toBe(chaves[0]);

    const repeticao = await request.post("/api/leads", {
      headers: { host, origin: origem, "idempotency-key": chaves[0]! },
      data: gravacao.request().postDataJSON(),
    });
    expect(repeticao.status()).toBe(200);
    expect(await repeticao.json()).toEqual(confirmacao);

    const registros = await sql`
      select id, nome, email, empresa, cargo, unidades, telefone, origem, pagina, material_slug, utm, aceite_em, chave_envio
      from leads where email = ${email}
    `;
    expect(registros).toHaveLength(1);
    expect(registros[0]).toMatchObject({
      id: confirmacao.id,
      nome: "Pessoa de Teste",
      email,
      empresa: "Empresa de Teste",
      cargo: "Gerente de TI",
      unidades: "6 a 20",
      telefone: "53999112233",
      origem: "CHECKLIST",
      pagina: `${origem}/`,
      material_slug: "checklist-ciberseguranca",
      utm,
      aceite_em: expect.any(Date),
      chave_envio: chaves[0],
    });
  } finally {
    try {
      await sql`delete from leads where email = ${email}`;
    } finally {
      await sql.end();
    }
  }
});

test("o PDF direto é público e tem noindex", async ({ request }) => {
  const resposta = await request.get(pdf, { headers: { host }, maxRedirects: 0 });
  expect(resposta.status()).toBe(200);
  expect(resposta.headers()["content-type"]).toMatch(/^application\/pdf\b/);
  expect(resposta.headers()["x-robots-tag"]).toMatch(/\bnoindex\b/i);
  expect(await resposta.body()).toEqual(await readFile(`public${pdf}`));
});

test("o formulário institucional registra o contato e sua campanha", async ({ page }) => {
  const sql = postgres(validarBancoDeTeste(process.env.CORZ_TESTE_DATABASE_URL), { max: 1 });
  const email = `contato-${randomUUID()}@example.test`;
  try {
    await page.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.56" });
    await page.goto("/contato?utm_source=teste-contato");
    await page.locator("input[name='nome']").fill("Lead institucional");
    await page.locator("input[name='email']").fill(email);
    await page.locator("input[name='empresa']").fill("Empresa de teste");
    await page.locator("input[name='telefone']").fill("(53) 99990-0001");
    await page.locator("textarea[name='mensagem']").fill("Gostaria de conversar com o time da CORZ.");
    await page.getByRole("button", { name: "Enviar solicitação" }).click();
    await expect(page.getByText("Sua solicitação chegou até nós.")).toBeVisible();
    const [registro] = await sql`select origem, pagina, utm from leads where email = ${email}`;
    expect(registro).toMatchObject({ origem: "CONTATO", pagina: "/contato", utm: { utm_source: "teste-contato" } });
  } finally {
    await sql`delete from leads where email = ${email}`;
    await sql.end();
  }
});
