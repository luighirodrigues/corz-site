import { createHash, randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { generate, generateSecret } from "otplib";
import postgres from "postgres";
import { cifrar } from "../../src/lib/cifra";

const portaSftp = process.env.CORZ_TESTE_SFTP_PORTA;
const mailpit = process.env.CORZ_TESTE_MAILPIT_URL;
const base = "http://127.0.0.1:3015";
const pdf = Buffer.from("%PDF-1.7\n% documento fictício\n%%EOF");

test.skip(!portaSftp || !mailpit, "Defina o SFTP e o SMTP descartáveis para testar currículos.");

test("armazena currículo privado, controla o acesso e avisa o RH quando habilitado", async ({ request, playwright }) => {
  test.setTimeout(100_000);
  const sql = postgres(process.env.CORZ_TESTE_DATABASE_URL!, { max: 1 });
  const chave = randomUUID();
  const chaveComAviso = randomUUID();
  const destinoRh = `rh+${chave}@example.test`;
  const outroDestino = `operacoes+${chave}@example.test`;
  const contas: string[] = [];
  const contextos: APIRequestContext[] = [];

  async function sessao(cargo: "admin" | "suporte") {
    const id = randomUUID();
    const token = randomUUID();
    const csrf = Buffer.from(randomUUID()).toString("base64url").slice(0, 32);
    const hash = (valor: string) => createHash("sha256").update(valor).digest("hex");
    const anteriorCifra = process.env.CIFRA_SEGREDO;
    process.env.CIFRA_SEGREDO = Buffer.alloc(32, 7).toString("base64");
    const segredo = generateSecret();
    const segredoCifrado = cifrar(segredo);
    if (anteriorCifra === undefined) delete process.env.CIFRA_SEGREDO;
    else process.env.CIFRA_SEGREDO = anteriorCifra;
    await sql`insert into usuarios (id,nome,email,senha_hash,cargo_painel,dois_fatores,segredo_2fa)
      values (${id}, 'Conta de teste', ${`${id}@example.test`}, 'fixture', ${cargo}, true, ${segredoCifrado})`;
    contas.push(id);
    await sql`insert into sessoes (id,usuario_id,token_hash,csrf_hash,confirmada_em,expira_em)
      values (${randomUUID()}, ${id}, ${hash(token)}, ${hash(csrf)}, now(), now() + interval '1 hour')`;
    const contexto = await playwright.request.newContext({
      baseURL: base,
      extraHTTPHeaders: { Cookie: `corz_sessao=${token}; corz_csrf=${csrf}`, "X-Corz-CSRF": csrf },
    });
    contextos.push(contexto);
    return Object.assign(contexto, { segredo });
  }

  function enviar(submissao: string) {
    return request.post("/api/candidaturas", {
      headers: { "Idempotency-Key": submissao },
      multipart: {
        nome: "Pessoa candidata",
        email: `candidato+${submissao}@example.test`,
        area: "Suporte técnico",
        curriculo: { name: "curriculo.pdf", mimeType: "application/pdf", buffer: pdf },
      },
    });
  }

  const [configuracao] = await sql`select valor from configuracoes where chave = 'avisos_candidatura'`;
  try {
    const admin = await sessao("admin");
    const outroAdmin = await sessao("admin");
    const suporte = await sessao("suporte");
    const configurar = async (ator: typeof admin, ativo: boolean) => ator.post("/api/admin/integracoes/candidaturas", {
      data: { ativo, rh: destinoRh, outros: [outroDestino], codigo: await generate({ secret: ator.segredo }) },
    });
    expect((await configurar(admin, false)).status()).toBe(200);
    const primeiro = await enviar(chave);
    expect(primeiro.status()).toBe(200);
    const { id } = await primeiro.json() as { id: string };
    const [ausente] = await sql`select 1 from notificacoes where chave = ${`candidatura:${id}`}`;
    expect(ausente).toBeUndefined();

    const detalhe = await admin.get(`/admin/curriculos/${id}`);
    expect(detalhe.status()).toBe(200);
    const link = (await detalhe.text()).match(/href="(\/api\/admin\/curriculos\/[^"]+\/arquivo\?[^"]+)"/)?.[1];
    expect(link).toBeTruthy();
    const url = link!.replaceAll("&amp;", "&");
    expect((await request.get(url)).status()).toBe(401);
    expect((await suporte.get(url)).status()).toBe(403);
    expect((await outroAdmin.get(url)).status()).toBe(403);
    const arquivo = await admin.get(url);
    expect(arquivo.status()).toBe(200);
    expect(arquivo.headers()["content-disposition"]).toBe('attachment; filename="curriculo.pdf"');
    expect(await arquivo.body()).toEqual(pdf);
    const auditoria = await sql`select id from logs_auditoria where entidade_id = ${id} and acao = 'abrir_curriculo'`;
    expect(auditoria).toHaveLength(1);
    expect((await admin.delete(`/api/admin/curriculos/${id}`)).status()).toBe(200);
    expect((await admin.get(url)).status()).toBe(404);

    expect((await configurar(outroAdmin, true)).status()).toBe(200);
    const segundo = await enviar(chaveComAviso);
    expect(segundo.status()).toBe(200);
    const { id: avisado } = await segundo.json() as { id: string };
    const reenvio = await enviar(chaveComAviso);
    expect(reenvio.status()).toBe(200);
    expect((await reenvio.json()).id).toBe(avisado);
    await expect.poll(async () => {
      const [aviso] = await sql`select estado from notificacoes where chave = ${`candidatura:${avisado}`}`;
      return aviso?.estado;
    }).toBe("enviado");
    const relatorio = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${destinoRh}`)}`);
    expect(relatorio.ok).toBe(true);
    const caixa = await relatorio.json() as { messages: Array<{ To: { Address: string }[]; Attachments: number }> };
    expect(caixa.messages).toHaveLength(1);
    expect(caixa.messages[0]?.To.map(({ Address }) => Address)).toEqual([destinoRh, outroDestino]);
    expect(caixa.messages[0]?.Attachments).toBe(0);
    expect((await admin.delete(`/api/admin/curriculos/${avisado}`)).status()).toBe(200);
  } finally {
    const registros = await sql`select id from candidaturas where chave_envio in (${chave}, ${chaveComAviso}) and estado <> 'pendente'`;
    for (const { id } of registros) await contextos[0]?.delete(`/api/admin/curriculos/${id}`);
    if (configuracao) {
      await sql`update configuracoes set valor = ${sql.json(configuracao.valor)} where chave = 'avisos_candidatura'`;
    } else {
      await sql`delete from configuracoes where chave = 'avisos_candidatura'`;
    }
    for (const id of contas) await sql`delete from usuarios where id = ${id}`;
    for (const contexto of contextos) await contexto.dispose();
    await sql.end();
  }
});
