import { expect, test } from "@playwright/test";
import { hash } from "@node-rs/argon2";
import { generate } from "otplib";
import postgres from "postgres";
import { validarBancoDeTeste } from "../integration/banco-teste";

test("edita links no painel, mantém o rascunho privado e publica na nova ordem", async ({ page, context, baseURL }) => {
  const sql = postgres(validarBancoDeTeste(process.env.CORZ_TESTE_DATABASE_URL), { max: 1 });
  const id = crypto.randomUUID();
  const email = `editora-bio-${id}@example.test`;
  const senha = "Senha de teste para a bio! 2026";
  const chaves = ["bio.rascunho", "bio.publicada"];
  const anteriores = await sql<{ chave: string; valor: postgres.JSONValue; atualizado_em: Date }[]>`
    select chave, valor, atualizado_em from configuracoes where chave in ${sql(chaves)}
  `;
  const publica = await context.newPage();
  const urlBio = `${baseURL}/bio`;
  const visita = async () => {
    const resposta = await publica.goto(urlBio);
    expect(resposta?.status()).toBe(200);
    expect(resposta?.headers()["x-robots-tag"]).toContain("noindex");
    await expect(publica.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://corz.com.br/bio");
  };

  try {
    await sql`delete from configuracoes where chave in ${sql(chaves)}`;
    await sql`insert into usuarios (id, nome, email, senha_hash, cargo_painel) values (${id}, 'Editora de teste', ${email}, ${await hash(senha)}, 'conteudo')`;
    await visita();
    const links = publica.getByRole("navigation", { name: "Links da CORZ" });
    const diagnostico = "Solicitar diagnóstico gratuito";
    const comercial = "Falar com o comercial";
    const novo = "Fale com a equipe de teste";
    const primeiroLink = links.getByRole("link").first();
    await expect(primeiroLink).toContainText(diagnostico);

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
    const semCsrf = await page.request.post("/api/admin/bio", { data: { revisao: 0 } });
    expect(semCsrf.status()).toBe(403);

    await page.goto("/admin/bio");
    await expect(page.getByRole("heading", { name: "Link da bio" })).toBeVisible();
    await page.getByRole("group", { name: comercial }).getByRole("textbox", { name: "Título do link" }).fill(novo);
    await page.getByRole("button", { name: `Subir ${novo}` }).click();
    await page.getByRole("group", { name: diagnostico }).getByRole("checkbox", { name: "Visível na bio" }).uncheck();
    await expect(page.getByRole("button", { name: "Publicar", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Salvar rascunho" }).click();
    await expect(page.getByRole("status")).toHaveText("Rascunho salvo.");
    await visita();
    await expect(primeiroLink).toContainText(diagnostico);
    await expect(links.getByText(novo)).toHaveCount(0);

    await page.getByRole("button", { name: "Publicar", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Bio publicada.");
    await visita();
    await expect(primeiroLink).toContainText(novo);
    await expect(links.getByText(diagnostico)).toHaveCount(0);
  } finally {
    await publica.close();
    await sql.begin(async (tx) => {
      await tx`delete from configuracoes where chave in ${tx(chaves)}`;
      for (const anterior of anteriores) {
        await tx`insert into configuracoes (chave, valor, atualizado_em) values (${anterior.chave}, ${tx.json(anterior.valor)}, ${anterior.atualizado_em})`;
      }
      await tx`delete from logs_auditoria where usuario_id = ${id}`;
      await tx`delete from usuarios where id = ${id}`;
      await tx`delete from tentativas_login where email = ${email}`;
    });
    await sql.end();
  }
});
