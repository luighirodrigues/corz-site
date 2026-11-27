import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import type { APIRequestContext } from "@playwright/test";
import { generate, generateSecret } from "otplib";
import postgres from "postgres";
import { hash } from "@node-rs/argon2";
import { cifrar, digerir, tokenAleatorio } from "../../src/lib/cifra";
import { validarBancoDeTeste } from "../integration/banco-teste";

async function csrf(request: APIRequestContext) {
  const estado = await request.storageState();
  return estado.cookies.find(({ name }) => name === "corz_csrf")?.value ?? "";
}

async function configurar2fa(request: APIRequestContext) {
  const inicio = await request.post("/api/admin/2fa", {
    data: { acao: "iniciar" }, headers: { "x-corz-csrf": await csrf(request) },
  });
  expect(inicio.status()).toBe(200);
  const { segredo } = await inicio.json();
  expect(segredo).toEqual(expect.any(String));
  const resposta = await request.post("/api/admin/2fa", {
    data: { acao: "confirmar", codigo: await generate({ secret: segredo }) },
    headers: { "x-corz-csrf": await csrf(request) },
  });
  return { resposta, segredo: segredo as string };
}

async function linkDoEmail(mailpit: string, email: string, caminho: string) {
  const url = new URL("/view/latest.html", mailpit);
  url.searchParams.set("query", `to:${email}`);
  let href: string | undefined;
  await expect.poll(async () => {
    const mensagem = await fetch(url);
    if (!mensagem.ok) return false;
    href = [...(await mensagem.text()).matchAll(/href="([^"]+)"/g)]
      .map((resultado) => resultado[1])
      .find((endereco) => endereco?.includes(`${caminho}`) && endereco.includes("#token="));
    return Boolean(href);
  }).toBe(true);
  return new URL(href!);
}

test("senha por si só não abre o painel e o segundo fator não pode ser desativado", async ({ request }) => {
  const sql = postgres(validarBancoDeTeste(process.env.CORZ_TESTE_DATABASE_URL), { max: 1 });
  const id = crypto.randomUUID();
  const email = `painel-${id}@example.com`;
  const senha = "Senha local para teste 2026!";
  try {
    await sql`insert into usuarios (id, nome, email, senha_hash, cargo_painel) values (${id}, 'Teste', ${email}, ${await hash(senha)}, 'suporte')`;
    const login = await request.post("/api/admin/sessao", { data: { email, senha } });
    expect(login.status()).toBe(200);
    expect(await login.json()).toMatchObject({ precisa2fa: true, configurar2fa: true });
    expect((await request.get("/admin", { maxRedirects: 0 })).status()).toBe(307);
    const semCsrf = await request.post("/api/admin/2fa", { data: { acao: "iniciar" } });
    expect(semCsrf.status()).toBe(403);
    const { resposta: finalizar } = await configurar2fa(request);
    expect(await finalizar.json()).toMatchObject({ ok: true, codigos: expect.arrayContaining([expect.any(String)]) });
    expect(await csrf(request)).not.toBe("");
    expect((await request.get("/admin")).status()).toBe(200);
    const proibido = await request.post("/api/admin/2fa", {
      data: { acao: "desativar", senha },
      headers: { "x-corz-csrf": await csrf(request) },
    });
    expect(proibido.status()).toBe(400);
    expect((await request.patch("/api/admin/acesso/usuarios", {
      data: { id, cargo: "admin" }, headers: { "x-corz-csrf": await csrf(request) },
    })).status()).toBe(403);
    expect((await request.get("/api/admin/seguranca/auditoria")).status()).toBe(403);
    expect((await request.get("/api/admin/usuarios")).status()).toBe(404);
  } finally {
    await sql`delete from logs_auditoria where usuario_id = ${id}`;
    await sql`delete from usuarios where id = ${id}`;
    await sql`delete from tentativas_login where email = ${email}`;
    await sql.end();
  }
});

test("convite expirado é recusado e convite válido ativa a conta uma vez", async ({ page }) => {
  const sql = postgres(validarBancoDeTeste(process.env.CORZ_TESTE_DATABASE_URL), { max: 1 });
  const id = randomUUID();
  const email = `convite-${id}@example.com`;
  const token = tokenAleatorio();
  const tokenHash = digerir(token);
  const senha = "Senha nova para convite 2026!";
  try {
    await sql`insert into usuarios (id, nome, email, senha_hash, cargo_painel, ativo, convidado_em)
      values (${id}, 'Convite', ${email}, '', 'comercial', false, now())`;
    await sql`insert into tokens_acesso (id, usuario_id, tipo, token_hash, expira_em)
      values (${randomUUID()}, ${id}, 'convite', ${tokenHash}, now() - interval '1 second')`;

    await page.goto(`/admin/convite#token=${token}`);
    await expect(page.getByRole("heading", { name: "Aceitar convite" })).toBeVisible();
    const enviarSenha = async () => {
      await page.getByLabel("Nova senha", { exact: true }).fill(senha);
      await page.getByLabel("Confirme a senha").fill(senha);
      await page.getByRole("button", { name: "Aceitar convite" }).click();
    };
    await enviarSenha();
    await expect(page.locator("form").getByRole("alert")).toHaveText("Link inválido, expirado ou já utilizado.");
    await expect(page).toHaveURL(/\/admin\/convite$/);

    await sql`update tokens_acesso set expira_em = now() + interval '48 hours' where usuario_id = ${id}`;
    await enviarSenha();
    await expect(page.getByRole("status")).toContainText("Convite aceito");
    const reutilizado = await page.request.post("/api/admin/acesso/convite", { data: { token, senha } });
    expect(reutilizado.status()).toBe(410);

    await page.getByRole("link", { name: "Entrar no painel" }).click();
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill(senha);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("heading", { name: "Configure o segundo fator" })).toBeVisible();
  } finally {
    await sql`delete from logs_auditoria where usuario_id = ${id}`;
    await sql`delete from usuarios where id = ${id}`;
    await sql`delete from tentativas_login where email in (${email}, ${`resgate:${tokenHash}`})`;
    await sql.end();
  }
});

test("admin criado pelo CLI entra, revoga sessão e recupera a senha com auditoria", async ({ request, page, playwright, baseURL }) => {
  const databaseUrl = validarBancoDeTeste(process.env.CORZ_TESTE_DATABASE_URL);
  const sql = postgres(databaseUrl, { max: 1 });
  const email = `primeiro-admin-${randomUUID()}@example.com`;
  const emailDesconhecido = `desconhecido-${randomUUID()}@example.com`;
  const emailConvidado = `smtp-convite-${randomUUID()}@example.com`;
  let token = tokenAleatorio();
  const mailpit = process.env.CORZ_TESTE_SMTP_PORTA && process.env.CORZ_TESTE_MAILPIT_URL;
  const senhaNova = "Senha recuperada no teste 2026!";
  const env = { ...process.env, DATABASE_URL: databaseUrl };
  const cli = ["--import", "tsx", "scripts/usuario.ts"];
  const outraSessao = await playwright.request.newContext({ baseURL });

  try {
    const saida = execFileSync(process.execPath, [...cli, "criar", "Admin de teste", email, "admin"], { env, encoding: "utf8" });
    const senha = saida.match(/Senha\s+:\s+([^\s]+)/)?.[1];
    expect(senha).toBeTruthy();
    const [admin] = await sql`select id, cargo_painel from usuarios where email = ${email}`;
    expect(admin.cargo_painel).toBe("admin");

    const [contagem] = await sql`select count(*)::int as total from usuarios where cargo_painel = 'admin' and ativo`;
    expect(contagem.total).toBe(1);
    const tirarCargo = spawnSync(process.execPath, [...cli, "cargo", email, "gerente"], { env, encoding: "utf8" });
    expect(tirarCargo.status).toBe(1);
    expect(tirarCargo.stderr).toContain("administrador ativo");
    const desativar = spawnSync(process.execPath, [...cli, "desativar", email], { env, encoding: "utf8" });
    expect(desativar.status).toBe(1);
    expect(desativar.stderr).toContain("administrador ativo");

    expect((await request.post("/api/admin/sessao", { data: { email, senha } })).status()).toBe(200);
    const { resposta: configuracao, segredo } = await configurar2fa(request);
    expect(configuracao.status()).toBe(200);
    const { codigos } = await configuracao.json();
    expect((await request.get("/admin")).status()).toBe(200);

    expect((await outraSessao.post("/api/admin/sessao", { data: { email, senha } })).status()).toBe(200);
    expect((await outraSessao.post("/api/admin/2fa", {
      data: { acao: "confirmar", codigo: codigos[0] },
      headers: { "x-corz-csrf": await csrf(outraSessao) },
    })).status()).toBe(200);
    const tokenOutraSessao = (await outraSessao.storageState()).cookies.find(({ name }) => name === "corz_sessao")?.value;
    expect(tokenOutraSessao).toBeTruthy();
    const [outra] = await sql`select id from sessoes where token_hash = ${digerir(tokenOutraSessao!)}`;
    const revogada = await request.delete("/api/admin/acesso/seguranca", {
      data: { id: outra.id }, headers: { "x-corz-csrf": await csrf(request) },
    });
    expect(revogada.status()).toBe(200);
    expect((await outraSessao.get("/admin", { maxRedirects: 0 })).status()).toBe(307);
    const auditoria = await request.get(`/api/admin/seguranca/auditoria?usuarioId=${admin.id}&acao=revogar_sessao`);
    expect(auditoria.status()).toBe(200);
    expect(await auditoria.text()).toContain(outra.id);

    if (mailpit) {
      const codigoConvite = await generate({ secret: segredo, epoch: Math.floor(Date.now() / 1000) + 30 });
      const convite = await request.post("/api/admin/acesso/usuarios", {
        data: { nome: "Convidada por SMTP", email: emailConvidado, cargo: "gerente", codigo: codigoConvite },
        headers: { "x-corz-csrf": await csrf(request) },
      });
      expect(convite.status()).toBe(200);
      const link = await linkDoEmail(mailpit, emailConvidado, "/admin/convite");
      const tokenConvite = new URLSearchParams(link.hash.slice(1)).get("token");
      expect(tokenConvite).toMatch(/^[\w-]{43}$/);
      const [registro] = await sql`select token_hash, extract(epoch from expira_em - criado_em)::int as duracao
        from tokens_acesso where usuario_id in (select id from usuarios where email = ${emailConvidado})`;
      expect(registro.token_hash).toBe(digerir(tokenConvite!));
      expect(registro.duracao).toBeCloseTo(172800, 0);
    }

    await page.goto("/admin/login");
    await page.getByRole("link", { name: "Esqueci minha senha" }).click();
    await page.getByLabel("E-mail").fill(email);
    await page.getByRole("button", { name: "Enviar link" }).click();
    await expect(page.getByRole("status")).toContainText("Se houver uma conta ativa");
    const retornoDesconhecido = await page.request.post("/api/admin/acesso/recuperacao", { data: { email: emailDesconhecido } });
    expect(retornoDesconhecido.status()).toBe(200);
    expect(await retornoDesconhecido.json()).toEqual({ ok: true });
    const [recuperacao] = await sql`select token_hash, extract(epoch from expira_em - criado_em)::int as duracao
      from tokens_acesso where usuario_id = ${admin.id} and tipo = 'recuperacao'`;
    expect(recuperacao.duracao).toBeCloseTo(1800, 0);
    if (mailpit) {
      const link = await linkDoEmail(mailpit, email, "/admin/recuperar");
      expect(link.searchParams.get("modo")).toBe("redefinir");
      token = new URLSearchParams(link.hash.slice(1)).get("token") ?? "";
      expect(token).toMatch(/^[\w-]{43}$/);
      expect(recuperacao.token_hash).toBe(digerir(token));
    } else {
      await sql`update tokens_acesso set token_hash = ${digerir(token)} where usuario_id = ${admin.id} and tipo = 'recuperacao'`;
    }

    await page.goto(`/admin/recuperar?modo=redefinir#token=${token}`);
    await page.getByLabel("Nova senha", { exact: true }).fill(senhaNova);
    await page.getByLabel("Confirme a senha").fill(senhaNova);
    await page.getByRole("button", { name: "Salvar nova senha" }).click();
    await expect(page.getByRole("status")).toContainText("Senha redefinida");
    expect((await request.get("/admin", { maxRedirects: 0 })).status()).toBe(307);
    const loginNovo = await request.post("/api/admin/sessao", { data: { email, senha: senhaNova } });
    expect(loginNovo.status()).toBe(200);
    expect(await loginNovo.json()).toMatchObject({ precisa2fa: true, configurar2fa: false });
  } finally {
    await outraSessao.dispose();
    await sql`delete from logs_auditoria where usuario_id in (select id from usuarios where email = ${email})
      or (acao in ('criar_conta_cli', 'redefinir_senha_cli') and entidade_id in (select id from usuarios where email = ${email}))`;
    await sql`delete from usuarios where email in (${email}, ${emailConvidado})`;
    await sql`delete from tentativas_login where email in (${email}, ${emailDesconhecido}, ${`resgate:${digerir(token)}`})`;
    await sql.end();
  }
});

test("login bloqueia a conta após o limite da janela", async ({ request }) => {
  const sql = postgres(validarBancoDeTeste(process.env.CORZ_TESTE_DATABASE_URL), { max: 1 });
  const id = randomUUID();
  const email = `bloqueio-${id}@example.com`;
  const ip = "192.0.2.91";
  const senha = "Senha correta para teste 2026!";
  try {
    await sql`insert into usuarios (id, nome, email, senha_hash, cargo_painel) values (${id}, 'Bloqueio', ${email}, ${await hash(senha)}, 'suporte')`;
    const [politica] = await sql`select tentativas_por_email from politica_admin where id = 'painel'`;
    const limite = politica?.tentativas_por_email ?? 5;
    for (let i = 0; i < limite; i++) {
      const invalido = await request.post("/api/admin/sessao", {
        data: { email, senha: "Senha errada no teste 2026!" }, headers: { "x-forwarded-for": ip },
      });
      expect(invalido.status()).toBe(401);
    }
    const bloqueado = await request.post("/api/admin/sessao", {
      data: { email, senha }, headers: { "x-forwarded-for": ip },
    });
    expect(bloqueado.status()).toBe(429);
  } finally {
    await sql`delete from logs_auditoria where acao = 'falha_login' and ip = ${ip}`;
    await sql`delete from usuarios where id = ${id}`;
    await sql`delete from tentativas_login where email = ${email}`;
    await sql.end();
  }
});

test("a agência lê leads sem exportar e suporte vê apenas a sua operação", async ({ playwright, baseURL }) => {
  const sql = postgres(validarBancoDeTeste(process.env.CORZ_TESTE_DATABASE_URL), { max: 1 });
  const idLead = randomUUID();
  const ids: string[] = [];
  const contextos: APIRequestContext[] = [];
  const nomeLead = `Lead restrito ${idLead}`;
  try {
    await sql`insert into leads (id,nome,email,origem,utm)
      values (${idLead}, ${nomeLead}, 'fixture@example.test', 'CHECKLIST', ${sql.json({ campaign: "teste-admin" })})`;
    const sessaoPara = async (cargo: string) => {
      const id = randomUUID();
      ids.push(id);
      const token = tokenAleatorio();
      const csrf = tokenAleatorio(24);
      await sql`insert into usuarios (id,nome,email,senha_hash,cargo_painel,dois_fatores,segredo_2fa)
        values (${id}, 'Perfil de teste', ${`${id}@example.test`}, 'fixture', ${cargo}, true, 'fixture')`;
      await sql`insert into sessoes (id,usuario_id,token_hash,csrf_hash,confirmada_em,expira_em)
        values (${randomUUID()}, ${id}, ${digerir(token)}, ${digerir(csrf)}, now(), now() + interval '1 hour')`;
      const contexto = await playwright.request.newContext({
        baseURL,
        extraHTTPHeaders: { Cookie: `corz_sessao=${token}; corz_csrf=${csrf}`, "X-Corz-CSRF": csrf },
      });
      contextos.push(contexto);
      return contexto;
    };
    const agencia = await sessaoPara("agencia");
    const painelAgencia = await (await agencia.get("/admin")).text();
    expect(painelAgencia).toContain(nomeLead);
    expect(painelAgencia).toContain("Artigos agendados");
    expect(painelAgencia).not.toContain("Chamados abertos");
    const detalhe = await (await agencia.get(`/admin/leads/${idLead}`)).text();
    expect(detalhe).toContain("Landing do checklist");
    expect(detalhe).toContain("teste-admin");
    expect((await agencia.get("/api/admin/leads/exportar")).status()).toBe(403);
    expect((await agencia.post(`/api/admin/leads/${idLead}/salesforce`, { data: {} })).status()).toBe(403);
    expect((await agencia.post("/api/admin/acesso/usuarios", { data: {} })).status()).toBe(403);

    const suporte = await sessaoPara("suporte");
    const painelSuporte = await (await suporte.get("/admin")).text();
    expect(painelSuporte).toContain("Chamados abertos");
    expect(painelSuporte).not.toContain(nomeLead);
    expect(painelSuporte).not.toContain("Currículos nos últimos");
    expect((await suporte.get("/admin/curriculos")).status()).toBe(404);
    expect((await suporte.get("/admin/leads")).status()).toBe(404);
  } finally {
    for (const contexto of contextos) await contexto.dispose();
    for (const id of ids) await sql`delete from usuarios where id = ${id}`;
    await sql`delete from leads where id = ${idLead}`;
    await sql.end();
  }
});

test("tentativas de login de outros IPs não travam o acesso do usuário legítimo", async ({ request }) => {
  const sql = postgres(validarBancoDeTeste(process.env.CORZ_TESTE_DATABASE_URL), { max: 1 });
  const id = randomUUID();
  const email = `distribuido-${id}@example.com`;
  const senha = "Senha correta para teste 2026!";
  try {
    await sql`insert into usuarios (id, nome, email, senha_hash, cargo_painel) values (${id}, 'Distribuído', ${email}, ${await hash(senha)}, 'suporte')`;
    for (let i = 1; i <= 5; i++) {
      const falha = await request.post("/api/admin/sessao", {
        data: { email, senha: "Senha errada no teste 2026!" },
        headers: { "x-forwarded-for": `198.51.100.${i}` },
      });
      expect(falha.status()).toBe(401);
    }
    const legitimo = await request.post("/api/admin/sessao", {
      data: { email, senha },
      headers: { "x-forwarded-for": "198.51.100.250" },
    });
    expect(legitimo.status()).toBe(200);
  } finally {
    await sql`delete from logs_auditoria where acao = 'falha_login' and ip like '198.51.100.%'`;
    await sql`delete from usuarios where id = ${id}`;
    await sql`delete from tentativas_login where email = ${email}`;
    await sql.end();
  }
});

test("ações sensíveis exigem TOTP inédito e exportações registram auditoria", async ({ playwright, baseURL }) => {
  const sql = postgres(validarBancoDeTeste(process.env.CORZ_TESTE_DATABASE_URL), { max: 1 });
  const id = randomUUID();
  const email = `totp-sensivel-${id}@example.com`;
  const token = tokenAleatorio();
  const tokenCsrf = tokenAleatorio(24);
  const anteriorCifra = process.env.CIFRA_SEGREDO;
  process.env.CIFRA_SEGREDO = Buffer.alloc(32, 7).toString("base64");
  const segredo = generateSecret();
  const contexto = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { Cookie: `corz_sessao=${token}; corz_csrf=${tokenCsrf}`, "X-Corz-CSRF": tokenCsrf },
  });
  try {
    await sql`insert into usuarios (id, nome, email, senha_hash, cargo_painel, dois_fatores, segredo_2fa)
      values (${id}, 'Admin TOTP', ${email}, 'fixture', 'admin', true, ${cifrar(segredo)})`;
    await sql`insert into sessoes (id, usuario_id, token_hash, csrf_hash, confirmada_em, expira_em)
      values (${randomUUID()}, ${id}, ${digerir(token)}, ${digerir(tokenCsrf)}, now(), now() + interval '1 hour')`;

    expect((await contexto.post("/api/admin/leads/exportar", { data: { q: "", origem: "" } })).status()).toBe(422);

    const codigo = await generate({ secret: segredo });
    const exportacao = await contexto.post("/api/admin/leads/exportar", { data: { q: "", origem: "", codigo } });
    expect(exportacao.status()).toBe(200);
    expect(exportacao.headers()["content-type"]).toContain("text/csv");

    expect((await contexto.post("/api/admin/leads/exportar", { data: { q: "", origem: "", codigo } })).status()).toBe(422);

    const auditoriaCsv = await contexto.get("/api/admin/seguranca/auditoria");
    expect(auditoriaCsv.status()).toBe(200);

    const eventos = await sql`select acao from logs_auditoria where usuario_id = ${id}`;
    expect(eventos.map((e) => e.acao)).toEqual(expect.arrayContaining([
      "exportar_leads", "exportar_auditoria", "falha_2fa_sensivel",
    ]));
    const tentativas = await sql`select sucesso from tentativas_login where email = ${email} and tipo = '2fa' order by criado_em`;
    expect(tentativas.map((tentativa) => tentativa.sucesso)).toEqual([true, false]);

    await sql`insert into tentativas_login (id, tipo, email, ip, sucesso)
      select gen_random_uuid(), tipo, email, ip, false from tentativas_login cross join generate_series(1, 20)
      where email = ${email} and tipo = '2fa' and not sucesso`;
    expect((await contexto.post("/api/admin/leads/exportar", { data: { q: "", origem: "", codigo } })).status()).toBe(429);
  } finally {
    if (anteriorCifra === undefined) delete process.env.CIFRA_SEGREDO;
    else process.env.CIFRA_SEGREDO = anteriorCifra;
    await contexto.dispose();
    await sql`delete from logs_auditoria where usuario_id = ${id}`;
    await sql`delete from tentativas_login where email = ${email}`;
    await sql`delete from usuarios where id = ${id}`;
    await sql.end();
  }
});
