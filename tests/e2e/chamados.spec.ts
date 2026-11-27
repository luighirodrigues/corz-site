import { createHash, randomBytes, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { validarBancoDeTeste } from "../integration/banco-teste";

const digerir = (dado: string) => createHash("sha256").update(dado).digest("hex");

test("o suporte localiza o protocolo, assume o chamado e envia uma resposta ao cliente", async ({ page, request, baseURL }) => {
  test.setTimeout(60_000);
  const sql = postgres(validarBancoDeTeste(process.env.CORZ_TESTE_DATABASE_URL), { max: 1 });
  const id = randomUUID();
  const idComercial = randomUUID();
  const emailCliente = `cliente-${id}@example.test`;
  const token = randomBytes(32).toString("base64url");
  const csrf = randomBytes(24).toString("base64url");
  const tokenComercial = randomBytes(32).toString("base64url");
  const nomeSuporte = `Suporte ${id.slice(0, 8)}`;
  const protocolo = /^CZ-[A-Z0-9]{6}$/;
  const texto = "A equipe técnica está verificando o link da unidade.";
  try {
    await sql`insert into usuarios (id, nome, email, senha_hash, cargo_painel, dois_fatores, segredo_2fa)
      values (${id}, ${nomeSuporte}, ${`equipe-${id}@example.test`}, 'fixture', 'suporte', true, 'fixture'),
        (${idComercial}, 'Comercial de teste', ${`comercial-${id}@example.test`}, 'fixture', 'comercial', true, 'fixture')`;
    await sql`insert into sessoes (id, usuario_id, token_hash, csrf_hash, confirmada_em, expira_em)
      values (${randomUUID()}, ${id}, ${digerir(token)}, ${digerir(csrf)}, now(), now() + interval '15 minutes'),
        (${randomUUID()}, ${idComercial}, ${digerir(tokenComercial)}, ${digerir(csrf)}, now(), now() + interval '15 minutes')`;

    await page.goto("/suporte/abrir-chamado");
    await page.getByLabel("Seu nome").fill("Cliente de Teste");
    await page.getByLabel("Empresa").fill("CORZ Teste do Site");
    await page.getByLabel("E-mail", { exact: false }).fill(emailCliente);
    await page.getByLabel("Telefone para retorno").fill("53999112233");
    await page.getByLabel("Unidade afetada").fill("Loja 14");
    await page.getByLabel("O que está acontecendo").fill("O link da loja fica indisponível desde o início do dia.");
    const abertura = page.waitForResponse((resposta) => resposta.url() === `${baseURL}/api/chamados`);
    await page.getByRole("button", { name: "Abrir chamado", exact: true }).click();
    const retornoAbertura = await abertura;
    expect(await retornoAbertura.json()).toMatchObject({ ok: true, protocolo: expect.stringMatching(protocolo) });
    await expect(page.getByText("Chamado aberto", { exact: true })).toBeVisible();
    const codigo = await page.getByText(protocolo).innerText();

    await page.context().addCookies([
      { name: "corz_sessao", value: token, url: baseURL!, httpOnly: true },
      { name: "corz_csrf", value: csrf, url: baseURL! },
    ]);
    await page.goto("/admin/chamados");
    await page.getByRole("heading", { name: "Chamados de suporte" }).waitFor();
    await page.getByLabel("Protocolo, empresa ou e-mail").fill(codigo);
    await page.getByRole("button", { name: "Filtrar" }).click();
    await expect(page).toHaveURL(new RegExp(`q=${codigo}`));
    await expect(page.getByRole("row").filter({ hasText: codigo })).toHaveCount(1);
    await page.getByRole("link", { name: codigo }).click();
    await expect(page.getByRole("heading", { name: new RegExp(codigo) })).toBeVisible();

    const [chamado] = await sql`select id from chamados where protocolo = ${codigo}`;
    const api = `/api/admin/chamados/${chamado.id}`;
    expect((await request.get(api)).status()).toBe(401);
    const comercial = { cookie: `corz_sessao=${tokenComercial}; corz_csrf=${csrf}`, "x-corz-csrf": csrf };
    expect((await request.get(api, { headers: comercial })).status()).toBe(403);
    expect((await request.post(`${api}/respostas`, { headers: comercial, data: { mensagem: texto, chaveEnvio: randomUUID() } })).status()).toBe(403);
    expect((await page.request.patch(api, { data: { status: "fechado" } })).status()).toBe(403);

    const atendimento = page.getByRole("region", { name: "Atendimento" });
    await atendimento.getByLabel("Status").selectOption("em_atendimento");
    await atendimento.getByLabel("Responsável").selectOption(id);
    await atendimento.getByRole("button", { name: "Salvar atendimento" }).click();
    await expect(atendimento.getByText(`Em atendimento · ${nomeSuporte}`)).toBeVisible();

    await page.getByLabel("Resposta ao cliente").fill(texto);
    await page.getByRole("button", { name: "Enviar resposta" }).click();
    const historico = page.getByRole("region", { name: "Histórico" });
    await expect(historico.getByRole("listitem")).toHaveCount(3);
    await expect(historico.getByRole("listitem").nth(0)).toContainText("Chamado aberto pelo formulário do site");
    await expect(historico.getByRole("listitem").nth(1)).toContainText("Status alterado de Novo para Em atendimento");
    await expect(historico.getByRole("listitem").nth(2)).toContainText(texto);

    const mailpit = process.env.CORZ_TESTE_MAILPIT_URL;
    if (mailpit) {
      const origem = new URL(mailpit);
      expect(origem.hostname).toBe("127.0.0.1");
      const busca = new URL("/api/v1/search", origem);
      busca.searchParams.set("query", `to:${emailCliente}`);
      let mensagemId = "";
      await expect.poll(async () => {
        const resultado = await request.get(busca.href);
        const { messages } = await resultado.json() as { messages: { ID: string; Subject: string }[] };
        mensagemId = messages.find((msg) => msg.Subject.includes(codigo))?.ID ?? "";
        return Boolean(mensagemId);
      }, { timeout: 12_000 }).toBe(true);
      const mensagem = await request.get(new URL(`/api/v1/message/${mensagemId}`, origem).href);
      expect(await mensagem.json()).toMatchObject({ Text: expect.stringContaining(texto) });
      await expect.poll(async () => {
        const detalhe = await (await page.request.get(api)).json();
        return detalhe.eventos.at(-1)?.notificacaoEstado;
      }).toBe("enviado");
      await historico.getByRole("button", { name: "Atualizar histórico" }).click();
      await expect(historico.getByRole("listitem").nth(2)).toContainText("E-mail enviado");
    }
  } finally {
    try {
      const avisos = await sql`select e.notificacao_chave from chamado_eventos e join chamados c on c.id = e.chamado_id where c.email = ${emailCliente}`;
      await sql`delete from chamados where email = ${emailCliente}`;
      for (const { notificacao_chave } of avisos) {
        if (notificacao_chave) await sql`delete from notificacoes where chave = ${notificacao_chave}`;
      }
      await sql`delete from usuarios where id in (${id}, ${idComercial})`;
    } finally {
      await sql.end();
    }
  }
});
