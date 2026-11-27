import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { validarBancoDeTeste } from "../integration/banco-teste";

const origem = "http://lp.localhost:3015";
const host = new URL(origem).host;
const api = `${origem}/api/leads`;
const arquivo = "corz-checklist-ciberseguranca.pdf";
const pdfAntigo = `/checklist/${arquivo}`;
const pdfPrivado = `src/conteudo/anexos/${arquivo}`;
const assunto = "Seu checklist de cibersegurança CORZ";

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

test("a landing confirma o envio por e-mail, preserva a chave e não baixa o PDF", async ({ page, request }) => {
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

  let chaveAviso: string | undefined;
  try {
    await page.goto(destino.href);
    const formulario = page.getByRole("form", { name: /Receba o checklist de cibersegurança CORZ/ });
    const enviar = formulario.getByRole("button", { name: "Receba o checklist" });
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
    await expect(formulario.getByRole("alert"))
      .toContainText("Não foi possível registrar sua solicitação. Tente novamente em instantes.");
    for (const [campo, valor] of campos) await expect(campo).toHaveValue(valor);
    await expect(unidades).toHaveValue("6 a 20");
    await expect(aceite).toBeChecked();
    await expect(enviar).toBeEnabled();
    expect(downloads).toHaveLength(0);
    expect(await sql`select id from leads where email = ${email}`).toHaveLength(0);

    const resposta = page.waitForResponse((recebida) => recebida.url() === api);
    await enviar.click();
    const gravacao = await resposta;
    expect(gravacao.status()).toBe(202);
    const confirmacao = await gravacao.json();
    expect(confirmacao).toEqual({ ok: true, entrega: "email" });

    const status = page.getByRole("status");
    await expect(status.getByRole("heading", { name: "Confira seu e-mail" })).toBeVisible();
    await expect(status).toContainText(`vamos enviar o checklist para ${email}`);
    await expect(status).toContainText("confira a pasta de spam");
    await expect(page.getByRole("link", { name: /Baixar o PDF/ })).toHaveCount(0);
    expect(downloads).toHaveLength(0);
    expect(chaves).toHaveLength(2);
    expect(chaves[0]).toMatch(/^[a-f0-9-]{36}$/);
    expect(chaves[1]).toBe(chaves[0]);

    const repeticao = await request.post("/api/leads", {
      headers: { host, origin: origem, "idempotency-key": chaves[0]! },
      data: gravacao.request().postDataJSON(),
    });
    expect(repeticao.status()).toBe(202);
    expect(await repeticao.json()).toEqual(confirmacao);

    const registros = await sql`
      select id, nome, email, empresa, cargo, unidades, telefone, origem, pagina, material_slug, utm, aceite_em, chave_envio
      from leads where email = ${email}
    `;
    expect(registros).toHaveLength(1);
    expect(registros[0]).toMatchObject({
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
    const chaveNotificacao = `checklist:${registros[0]!.id}`;
    chaveAviso = chaveNotificacao;

    const mailpit = process.env.CORZ_TESTE_MAILPIT_URL;
    if (mailpit) {
      const origemMailpit = new URL(mailpit);
      expect(origemMailpit.hostname).toBe("127.0.0.1");
      await expect.poll(async () => {
        const [aviso] = await sql`select estado from notificacoes where chave = ${chaveNotificacao}`;
        return aviso?.estado;
      }, { timeout: 15_000 }).toBe("enviado");

      const busca = new URL("/api/v1/search", origemMailpit);
      busca.searchParams.set("query", `to:${email}`);
      const relatorio = await request.get(busca.href);
      expect(relatorio.ok()).toBe(true);
      const { messages } = await relatorio.json() as { messages: Array<{ ID: string; Subject: string }> };
      expect(messages).toHaveLength(1);
      expect(messages[0]?.Subject).toBe(assunto);

      const mensagem = await request.get(new URL(`/api/v1/message/${messages[0]!.ID}`, origemMailpit).href);
      expect(mensagem.ok()).toBe(true);
      const detalhe = await mensagem.json() as {
        Text: string;
        Attachments: Array<{ PartID: string; FileName: string; ContentType: string }>;
      };
      expect(detalhe.Text).toContain("Olá, Pessoa de Teste!");
      expect(detalhe.Attachments).toHaveLength(1);
      expect(detalhe.Attachments[0]).toMatchObject({
        FileName: arquivo,
        ContentType: "application/pdf",
      });

      const parte = await request.get(new URL(
        `/api/v1/message/${messages[0]!.ID}/part/${detalhe.Attachments[0]!.PartID}`,
        origemMailpit,
      ).href);
      expect(parte.ok()).toBe(true);
      const recebido = await parte.body();
      expect(recebido.subarray(0, 5).toString()).toBe("%PDF-");
      expect(recebido).toEqual(await readFile(pdfPrivado));
    }
  } finally {
    try {
      if (chaveAviso) await sql`delete from notificacoes where chave = ${chaveAviso}`;
      await sql`delete from leads where email = ${email}`;
    } finally {
      await sql.end();
    }
  }
});

test("o PDF antigo não é mais público na landing nem no site", async ({ request }) => {
  for (const autoridade of [host, "corz.com.br"]) {
    const resposta = await request.get(pdfAntigo, { headers: { host: autoridade }, maxRedirects: 0 });
    expect(resposta.status(), autoridade).toBe(404);
  }
  const capa = await request.get("/lp/capa-checklist.jpg", { headers: { host }, maxRedirects: 0 });
  expect(capa.status()).toBe(200);
  expect(capa.headers()["content-type"]).toMatch(/^image\/jpeg\b/);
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
