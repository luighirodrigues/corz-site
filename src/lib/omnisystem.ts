import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { z } from "zod";
import { subchave } from "./cifra";

type Ambiente = Record<string, string | undefined>;

let avisoConfigParcial = false;

export function omnisystemAtivo(env: Ambiente = process.env) {
  const url = env.OMNISYSTEM_BASE_URL?.trim();
  const token = env.OMNISYSTEM_API_TOKEN?.trim();
  if (Boolean(url) !== Boolean(token)) {
    if (!avisoConfigParcial && env === process.env) {
      avisoConfigParcial = true;
      console.warn("[corz] Configuração do Omnisystem parcial: defina OMNISYSTEM_BASE_URL e OMNISYSTEM_API_TOKEN.");
    }
    return false;
  }
  return Boolean(url && token);
}

export function documentoOmnisystem(valor: unknown) {
  if (typeof valor !== "string" || !/^[0-9./\s-]{1,24}$/.test(valor)) return null;
  const digitos = valor.replace(/\D/g, "");
  return /^(\d{11}|\d{14})$/.test(digitos) && !/^(\d)\1+$/.test(digitos) ? digitos : null;
}

export function identificarDocumentoOmnisystem(documento: string, chaveEnvio: string) {
  return createHmac("sha256", subchave("omnisystem")).update(`omnisystem:${chaveEnvio}:${documento}`).digest("hex");
}

function hostPrivadoOuLoopback(hostname: string) {
  const limpo = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (limpo === "localhost" || limpo === "::1") return true;
  const versaoIp = isIP(limpo);
  if (versaoIp === 6) return /^f[cd]/.test(limpo);
  if (versaoIp !== 4) return false;

  const [primeiro, segundo] = limpo.split(".").map(Number);
  return primeiro === 127 || primeiro === 10 || (primeiro === 192 && segundo === 168) ||
    (primeiro === 172 && segundo >= 16 && segundo <= 31);
}

function configuracao(env: Ambiente) {
  const endereco = env.OMNISYSTEM_BASE_URL?.trim();
  const token = env.OMNISYSTEM_API_TOKEN?.trim();
  if (!endereco || !token || /[\r\n]/.test(token)) throw new Error("Configuração do Omnisystem incompleta.");
  const url = new URL(endereco);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("URL do Omnisystem inválida.");
  }
  if (url.protocol === "http:" && !hostPrivadoOuLoopback(url.hostname)) {
    throw new Error("URL do Omnisystem insegura: use HTTPS ou endereço privado/túnel.");
  }
  return { url, token };
}

function opcoes(token: string, init?: RequestInit): RequestInit {
  return {
    ...init,
    headers: { Accept: "application/json", "X-Api-Token": token, ...init?.headers },
    signal: AbortSignal.timeout(7_000),
    redirect: "error",
    cache: "no-store",
  };
}

const contato = z.object({ email: z.string().nullish() }).loose();
const clientes = z.array(z.object({
  id: z.int().positive(),
  documento: z.string().nullish(),
  cpf: z.string().nullish(),
  cnpj: z.string().nullish(),
  status: z.string(),
  email: z.string().nullish(),
  emails: z.array(z.string()).nullish(),
  contatos: z.array(contato).nullish(),
}).loose());
const chamadoCriado = z.object({ id: z.int().positive(), cliente_id: z.int().positive() });

export type UrgenciaOmnisystem = "Alta" | "Média" | "Baixa";

export function urgenciaOmnisystem(criticidade: string): UrgenciaOmnisystem {
  if (criticidade === "parada-total") return "Alta";
  if (criticidade === "duvida") return "Baixa";
  return "Média";
}

function extrairEmailsCliente(cliente: z.infer<typeof clientes>[number]) {
  const bruto = [
    cliente.email,
    ...(cliente.emails ?? []),
    ...(cliente.contatos ?? []).map((c) => c.email),
  ];
  return [...new Set(
    bruto
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim().toLowerCase())
      .filter((item) => item.includes("@")),
  )];
}

export async function consultarClienteOmnisystem(
  valor: string,
  emailInformado?: string,
  env: Ambiente = process.env,
  requisitar = fetch,
): Promise<{ id: number; emailVerificado: boolean | null } | null> {
  const documento = documentoOmnisystem(valor);
  if (!documento) throw new Error("Documento inválido.");
  const { url, token } = configuracao(env);
  const destino = new URL("/api/clientes", url);
  destino.searchParams.set("documento", documento);
  const resposta = await requisitar(destino, opcoes(token));
  if (!resposta.ok) throw new Error(`Consulta Omnisystem recusada (HTTP ${resposta.status}).`);
  const exatos = clientes.parse(await resposta.json()).filter((cliente) =>
    [cliente.documento, cliente.cpf, cliente.cnpj].some((campo) => documentoOmnisystem(campo) === documento));
  if (exatos.length !== 1 || exatos[0].status !== "active") return null;
  const emails = extrairEmailsCliente(exatos[0]);
  const emailVerificado = emails.length && emailInformado
    ? emails.includes(emailInformado.trim().toLowerCase())
    : null;
  return { id: exatos[0].id, emailVerificado };
}

export async function buscarClienteOmnisystem(valor: string, env: Ambiente = process.env, requisitar = fetch) {
  const encontrado = await consultarClienteOmnisystem(valor, undefined, env, requisitar);
  return encontrado?.id ?? null;
}

type ResultadoCriacao = { estado: "enviado"; id: number } | { estado: "falhou"; codigo: number } | { estado: "incerto" };

export async function criarChamadoOmnisystem(
  {
    titulo,
    descricao,
    clienteId,
    urgencia = "Média",
    verificado = false,
  }: {
    titulo: string;
    descricao: string;
    clienteId: number;
    urgencia?: UrgenciaOmnisystem;
    verificado?: boolean;
  },
  env: Ambiente = process.env,
  requisitar = fetch,
): Promise<ResultadoCriacao> {
  const { url, token } = configuracao(env);
  const tituloMarcado = titulo.startsWith("[Site")
    ? titulo
    : `[${verificado ? "Site" : "Site — não verificado"}] ${titulo}`;
  try {
    const resposta = await requisitar(new URL("/api/chamados", url), opcoes(token, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        titulo: tituloMarcado,
        descricao,
        cliente_id: clienteId,
        origem: "API",
        tipo: "Incidente",
        urgencia,
      }),
    }));
    if ([400, 401, 403, 404, 422].includes(resposta.status)) return { estado: "falhou", codigo: resposta.status };
    if (!resposta.ok) return { estado: "incerto" };
    const retorno = chamadoCriado.safeParse(await resposta.json());
    return retorno.success && retorno.data.cliente_id === clienteId
      ? { estado: "enviado", id: retorno.data.id }
      : { estado: "incerto" };
  } catch {
    return { estado: "incerto" };
  }
}
