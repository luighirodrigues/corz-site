import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { validarBancoDeTeste } from "../integration/banco-teste";

const porta = Number(process.env.CORZ_TESTE_OMNISYSTEM_PORTA);
const digerir = (dado: string) => createHash("sha256").update(dado).digest("hex");

test("o formulário não vaza clientes na pré-consulta, coloca em triagem e só envia ao Omnisystem após aprovação", async ({ page, request, baseURL }) => {
  test.skip(!porta, "Configure CORZ_TESTE_OMNISYSTEM_PORTA para rodar contra o servidor simulado.");
  const sql = postgres(validarBancoDeTeste(process.env.CORZ_TESTE_DATABASE_URL), { max: 1 });
  const usuarioId = randomUUID();
  const token = randomBytes(32).toString("base64url");
  const csrf = randomBytes(24).toString("base64url");
  const consultas: (string | null)[] = [];
  const ordens: unknown[] = [];
  const emailAberto = `omnisystem-${usuarioId}@example.test`;
  const api = createServer(async (req, res) => {
    if (req.headers["x-api-token"] !== "token-apenas-do-teste") {
      res.writeHead(401).end();
      return;
    }
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const json = { "Content-Type": "application/json; charset=utf-8" };
    if (req.method === "GET" && url.pathname === "/api/clientes") {
      const documento = url.searchParams.get("documento");
      consultas.push(documento);
      const clientes = documento === "01234567000123"
        ? [{ id: 12, documento, status: "active", email: "cadastro@empresa.test" }]
        : [];
      res.writeHead(200, json).end(JSON.stringify(clientes));
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/chamados") {
      const partes: Buffer[] = [];
      for await (const parte of req) partes.push(parte);
      ordens.push(JSON.parse(Buffer.concat(partes).toString("utf8")));
      res.writeHead(201, json).end(JSON.stringify({ id: 42, cliente_id: 12 }));
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve, reject) => api.once("error", reject).listen(porta, "127.0.0.1", resolve));
  try {
    await sql`insert into usuarios (id, nome, email, senha_hash, cargo_painel, dois_fatores, segredo_2fa)
      values (${usuarioId}, 'Suporte Omnisystem', ${`suporte-${usuarioId}@example.test`}, 'fixture', 'suporte', true, 'fixture')`;
    await sql`insert into sessoes (id, usuario_id, token_hash, csrf_hash, confirmada_em, expira_em)
      values (${randomUUID()}, ${usuarioId}, ${digerir(token)}, ${digerir(csrf)}, now(), now() + interval '15 minutes')`;

    expect((await request.post("/api/chamados/cliente", { data: { documento: "01.234.567/0001-23" } })).status()).toBe(404);

    const descricao = "A conexão da unidade parou após uma alteração de configuração.";
    async function preencherChamado(email: string) {
      await page.getByLabel("Seu nome").fill("Cliente de Teste");
      await page.getByLabel("Empresa").fill("CORZ Teste do Site");
      await page.getByLabel("E-mail", { exact: false }).fill(email);
      await page.getByLabel("Telefone para retorno").fill("53999112233");
      await expect(page.getByLabel("Categoria").locator("option")).toHaveText(["Telefonia Móvel", "Telefonia Fixa", "Tecnologia"]);
      await page.getByLabel("Categoria").selectOption("telefonia-movel");
      await page.getByLabel("O que está acontecendo").fill(descricao);
    }

    await page.goto("/suporte/abrir-chamado");
    await expect(async () => {
      await page.locator('label:has(input[value="parada-total"])').click();
      await expect(page.locator('input[value="parada-total"]')).toBeChecked({ timeout: 500 });
    }).toPass({ timeout: 10_000 });
    const documento = page.getByLabel(/CPF|CNPJ/);
    await documento.fill("01.234.567/0001-23");
    await documento.press("Tab");
    expect(consultas).toEqual([]);
    await preencherChamado(emailAberto);
    await page.getByRole("button", { name: "Abrir chamado", exact: true }).click();
    await expect(page.getByText("Solicitação recebida", { exact: true })).toBeVisible();
    const protocolo = await page.getByText(/^CZ-[A-Z0-9]{6}$/).innerText();
    expect(consultas).toEqual(["01234567000123"]);
    expect(ordens).toEqual([]);

    await page.reload();
    await preencherChamado(emailAberto);
    await documento.fill("019.876.543-21");
    await page.getByRole("button", { name: "Abrir chamado", exact: true }).click();
    await expect(page.getByText("Solicitação recebida", { exact: true })).toBeVisible();
    expect(ordens).toEqual([]);

    const [chamado] = await sql`select id from chamados where protocolo = ${protocolo}`;
    await page.context().addCookies([
      { name: "corz_sessao", value: token, url: baseURL!, httpOnly: true },
      { name: "corz_csrf", value: csrf, url: baseURL! },
    ]);
    await page.goto(`/admin/chamados/${chamado.id}`);
    await expect(page.getByText("Aguardando triagem da equipe")).toBeVisible();
    await expect(page.locator("p[role='alert']").filter({ hasText: "não corresponde aos contatos cadastrados" })).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Aprovar e enviar ao Omnisystem" }).click();
    await expect.poll(() => ordens.length, { timeout: 15_000 }).toBe(1);
    expect(ordens).toEqual([{
      titulo: "[Site — não verificado] Telefonia Móvel",
      descricao,
      cliente_id: 12,
      origem: "API",
      tipo: "Incidente",
      urgencia: "Alta",
    }]);
  } finally {
    await sql`delete from logs_auditoria where usuario_id = ${usuarioId}`;
    const ids = await sql`select id from chamados where email = ${emailAberto}`;
    if (ids.length) {
      const chaves = ids.map((c) => `chamado:abertura:${c.id}`);
      await sql`delete from chamados where email = ${emailAberto}`;
      await sql`delete from notificacoes where chave = any(${chaves})`;
    }
    await sql`delete from usuarios where id = ${usuarioId}`;
    await sql.end();
    await new Promise<void>((resolve) => api.close(() => resolve()));
  }
});
