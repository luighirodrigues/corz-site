import { and, desc, eq, gt, gte, ne, notExists, or } from "drizzle-orm";
import { z } from "zod";
import { db, esquema } from "@/db";
import { registrarAuditoria, type Transacao } from "@/lib/admin/dados-acesso";

type Ambiente = Record<string, string | undefined>;
type Lead = typeof esquema.leads.$inferSelect;
const CONFIG = "salesforce";
const REG_CAMPO = /^[A-Za-z][A-Za-z0-9_]{0,79}$/;
const REG_ID = /^[A-Za-z0-9]{15}(?:[A-Za-z0-9]{3})?$/;
const CAMPOS = ["nome", "email", "empresa", "cargo", "telefone", "mensagem", "interesse", "origem", "unidades"] as const;
const DESTINO = z.union([z.string().regex(REG_CAMPO), z.literal("")]);
const mapaPadrao = {
  nome: "LastName", email: "Email", empresa: "Company", cargo: "Title", telefone: "Phone",
  mensagem: "Description", interesse: "", origem: "", unidades: "",
};

export const esquemaConfigSalesforce = z.object({
  automatico: z.boolean(),
  responsavel: z.union([z.string().regex(REG_ID), z.literal("")]),
  destinos: z.object({
    nome: z.string().regex(REG_CAMPO),
    empresa: z.string().regex(REG_CAMPO),
    email: DESTINO, cargo: DESTINO, telefone: DESTINO, mensagem: DESTINO,
    interesse: DESTINO, origem: DESTINO, unidades: DESTINO,
  }),
  destinatarios: z.array(z.email()).max(20),
}).refine(({ destinos }) => {
  const nomes = Object.values(destinos).filter(Boolean).map((campo) => campo.toLowerCase());
  return new Set(nomes).size === nomes.length && nomes.every((campo) => !["id", "ownerid", "attributes", "constructor"].includes(campo));
});

type Config = z.infer<typeof esquemaConfigSalesforce>;
const configPadrao: Config = { automatico: false, responsavel: "", destinos: mapaPadrao, destinatarios: [] };
const schemaSalvo = esquemaConfigSalesforce.and(z.object({ automaticoDesde: z.iso.datetime().nullable() }));
const tentativas = esquema.salesforceTentativas;
const leads = esquema.leads;
class ErroSalesforce extends Error {}

export async function lerConfigSalesforce(banco: Pick<typeof db, "select"> = db) {
  const config = esquema.configuracoes;
  const [linha] = await banco.select({ valor: config.valor }).from(config).where(eq(config.chave, CONFIG));
  return schemaSalvo.safeParse(linha?.valor).data ?? { ...configPadrao, automaticoDesde: null };
}

export async function gravarConfigSalesforce(config: Config, usuarioId: string) {
  const idExterno = process.env.SALESFORCE_EXTERNAL_ID?.toLowerCase();
  if (idExterno && Object.values(config.destinos).some((campo) => campo.toLowerCase() === idExterno)) {
    throw new ErroSalesforce("O External ID é reservado para a chave do lead.");
  }
  await db.transaction(async (tx) => {
    const anterior = await lerConfigSalesforce(tx);
    const automaticoDesde = config.automatico ? anterior.automaticoDesde ?? new Date().toISOString() : null;
    const valor = { ...config, automaticoDesde };
    const tabela = esquema.configuracoes;
    await tx.insert(tabela).values({ chave: CONFIG, valor })
      .onConflictDoUpdate({ target: tabela.chave, set: { valor, atualizadoEm: new Date() } });
    await registrarAuditoria({ usuarioId, acao: "configurar_salesforce", entidade: "integracao", detalhe: { automatico: config.automatico } }, tx);
  });
}

function origemSalesforce(valor: string, env: Ambiente) {
  const url = new URL(valor);
  const teste = env.CORZ_AMBIENTE === "teste" && url.protocol === "http:" && url.hostname === "127.0.0.1";
  const oficial = url.protocol === "https:" && url.hostname.endsWith(".salesforce.com") && !url.port;
  if ((!teste && !oficial) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new ErroSalesforce("Origem do Salesforce inválida.");
  }
  return url.origin;
}

async function sessaoRemota(env: Ambiente) {
  const fonte = env.SALESFORCE_ORIGEM;
  const clientId = env.SALESFORCE_CLIENT_ID;
  const segredo = env.SALESFORCE_CLIENT_SECRET;
  const externo = env.SALESFORCE_EXTERNAL_ID || "";
  const api = env.SALESFORCE_API_VERSAO || "v61.0";
  if (!fonte || !clientId || !segredo || !REG_CAMPO.test(externo) || !externo.endsWith("__c") || !/^v\d{2,3}\.0$/.test(api)) {
    throw new ErroSalesforce("Configuração do Salesforce incompleta.");
  }
  const origem = origemSalesforce(fonte, env);
  const login = await fetch(`${origem}/services/oauth2/token`, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: clientId, client_secret: segredo }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5_000),
  });
  if (!login.ok) throw new ErroSalesforce(`Autenticação no Salesforce falhou (HTTP ${login.status}).`);
  const resposta = z.object({ access_token: z.string().min(1), instance_url: z.string() }).parse(await login.json());
  const instancia = origemSalesforce(resposta.instance_url, env);
  if (env.CORZ_AMBIENTE === "teste" && instancia !== origem) throw new ErroSalesforce("Instância de teste inválida.");
  return { externo, base: `${instancia}/services/data/${api}/sobjects/Lead`, autorizacao: `Bearer ${resposta.access_token}` };
}

export async function testarSalesforce(env: Ambiente = process.env) {
  const sessao = await sessaoRemota(env);
  const resultado = await fetch(`${sessao.base}/describe`, {
    headers: { Authorization: sessao.autorizacao }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5_000),
  });
  if (!resultado.ok) throw new ErroSalesforce(`Consulta de metadados falhou (HTTP ${resultado.status}).`);
  const meta = z.object({
    createable: z.boolean(), updateable: z.boolean(),
    fields: z.array(z.object({
      name: z.string(), type: z.string(), length: z.number(),
      externalId: z.boolean(), unique: z.boolean(), createable: z.boolean(), updateable: z.boolean(),
    })),
  }).parse(await resultado.json());
  const config = await lerConfigSalesforce();
  const externo = meta.fields.find(({ name }) => name === sessao.externo);
  if (!externo?.unique || !externo.externalId || !externo.createable || externo.type !== "string" || externo.length < 36) {
    throw new ErroSalesforce("Configure o External ID do Lead como texto único, gravável e com pelo menos 36 caracteres.");
  }
  const aceitos = new Set(meta.fields.filter((campo) => campo.createable && campo.updateable).map((campo) => campo.name));
  const campos = [...Object.values(config.destinos), config.responsavel ? "OwnerId" : ""].filter(Boolean);
  if (!meta.createable || !meta.updateable || campos.some((campo) => !aceitos.has(campo))) {
    throw new ErroSalesforce("O usuário de integração precisa criar e atualizar Leads e os campos mapeados.");
  }
  return externo.name;
}

async function upsert(lead: Lead, config: Config, env: Ambiente) {
  const sessao = await sessaoRemota(env);
  const corpos = CAMPOS.flatMap((campo) => {
    const destino = config.destinos[campo];
    if (!destino) return [];
    if (destino.toLowerCase() === sessao.externo.toLowerCase()) {
      throw new ErroSalesforce("O External ID é reservado para a chave do lead.");
    }
    const valor = campo === "empresa" ? lead.empresa || "Não informada" : lead[campo];
    return valor == null ? [] : [[destino, valor]];
  });
  const dados = { ...Object.fromEntries(corpos), ...(config.responsavel ? { OwnerId: config.responsavel } : {}) };
  const uri = `${sessao.base}/${sessao.externo}/${encodeURIComponent(lead.id)}`;
  const opcoes = { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8_000) } as const;
  const resposta = await fetch(uri, {
    ...opcoes, method: "PATCH", body: JSON.stringify(dados),
    headers: { "Content-Type": "application/json", Authorization: sessao.autorizacao },
  });
  if (!resposta.ok) throw new ErroSalesforce(`Upsert recusado pelo Salesforce (HTTP ${resposta.status}).`);
  if (resposta.status !== 204) {
    const { id } = z.object({ id: z.string().regex(REG_ID), success: z.literal(true) }).parse(await resposta.json());
    return id;
  }
  const consulta = await fetch(`${uri}?fields=Id`, { ...opcoes, headers: { Authorization: sessao.autorizacao } });
  if (!consulta.ok) throw new ErroSalesforce("O Salesforce não confirmou o identificador do lead.");
  return z.object({ Id: z.string().regex(REG_ID) }).parse(await consulta.json()).Id;
}

export function mensagemSalesforce(erro: unknown) {
  return erro instanceof ErroSalesforce ? erro.message : "Não foi possível confirmar a operação no Salesforce.";
}

async function gravarResultado(tx: Transacao, leadId: string, usuarioId: string | null, idRemoto: string | null, erro: string | null) {
  await tx.insert(tentativas).values({ leadId, usuarioId, sucesso: Boolean(idRemoto), idRemoto, erro });
  if (idRemoto) {
    await registrarAuditoria({ usuarioId, acao: "enviar_salesforce", entidade: "lead", entidadeId: leadId, detalhe: { idRemoto } }, tx);
  }
}

export async function enviarLeadSalesforce(id: string, usuarioId: string | null, env: Ambiente = process.env) {
  return db.transaction(async (tx) => {
    const [lead] = await tx.select().from(leads).where(and(eq(leads.id, id), ne(leads.origem, "SUPORTE"))).for("update");
    if (!lead) return { estado: "ausente" } as const;
    const [anterior] = await tx.select({ idRemoto: tentativas.idRemoto }).from(tentativas)
      .where(and(eq(tentativas.leadId, id), eq(tentativas.sucesso, true))).limit(1);
    if (anterior?.idRemoto) return { estado: "enviado", idRemoto: anterior.idRemoto } as const;
    const config = await lerConfigSalesforce(tx);
    let idRemoto: string;
    try {
      idRemoto = await upsert(lead, config, env);
    } catch (erro) {
      const mensagem = mensagemSalesforce(erro);
      await gravarResultado(tx, id, usuarioId, null, mensagem);
      return { estado: "falhou", erro: mensagem } as const;
    }
    await gravarResultado(tx, id, usuarioId, idRemoto, null);
    return { estado: "enviado", idRemoto } as const;
  });
}

export async function enviarSalesforceAutomatico(env: Ambiente = process.env) {
  const config = await lerConfigSalesforce();
  if (!config.automatico || !config.automaticoDesde) return;
  const recente = new Date(Date.now() - 5 * 60_000);
  const elegiveis = await db.select({ id: leads.id }).from(leads).where(and(
    ne(leads.origem, "SUPORTE"),
    gte(leads.criadoEm, new Date(config.automaticoDesde)),
    notExists(db.select({ id: tentativas.id }).from(tentativas).where(and(
      eq(tentativas.leadId, leads.id),
      or(eq(tentativas.sucesso, true), gt(tentativas.criadoEm, recente)),
    ))),
  )).orderBy(leads.criadoEm).limit(4);
  await Promise.allSettled(elegiveis.map(({ id }) => enviarLeadSalesforce(id, null, env)));
}

export function ultimasTentativasSalesforce(id: string) {
  return db.select({
    id: tentativas.id, sucesso: tentativas.sucesso, idRemoto: tentativas.idRemoto,
    erro: tentativas.erro, criadoEm: tentativas.criadoEm,
  }).from(tentativas).where(eq(tentativas.leadId, id)).orderBy(desc(tentativas.criadoEm)).limit(20);
}
