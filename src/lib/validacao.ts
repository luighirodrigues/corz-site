import { z } from "zod";
import { CATEGORIAS_CHAMADO } from "./categorias-chamado";

/** Limpa espaços e normaliza vazios para undefined. */
const texto = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo de ${max} caracteres.`)
    .transform((v) => (v === "" ? undefined : v))
    .optional();

/**
 * Restringe nomes informados em formulários públicos a letras, números,
 * espaços e pontuação simples, bloqueando URLs, domínios e símbolos que
 * clientes de e-mail transformam em links clicáveis.
 */
const nomePublico = z
  .string()
  .trim()
  .min(2, "Informe seu nome.")
  .max(160, "Nome muito longo.")
  .regex(/^[\p{L}\p{N}\s.'-]+$/u, "Use apenas letras, espaços e pontuação simples no nome.")
  .refine(
    (v) => !/(?:https?:\/\/|www\.|ftp:|\/\/|\.[a-z]{2,}(?:[.\/\s'-]|$))/i.test(v),
    "Não inclua links ou endereços no nome."
  );

const HOSTS_IMAGEM_ARTIGO = new Set([
  "corz.com.br",
  "www.corz.com.br",
  "agenciafleck.com.br",
  "www.agenciafleck.com.br",
]);

function hostSiteConfigurado() {
  try {
    return process.env.CORZ_ORIGEM_SITE ? new URL(process.env.CORZ_ORIGEM_SITE).hostname.toLowerCase() : null;
  } catch {
    return null;
  }
}

function urlImagemArtigoValida(valor: string) {
  if (!valor) return true;
  if (/^\/(?:api\/midias\/[A-Za-z0-9_-]+|(?:fotos|marca)\/[A-Za-z0-9/_-]+\.(?:png|jpe?g|webp|avif|svg))$/.test(valor) && !valor.includes("..")) {
    return true;
  }
  try {
    const url = new URL(valor);
    if (url.protocol !== "https:" || url.username || url.password) return false;
    const hostSite = hostSiteConfigurado();
    return HOSTS_IMAGEM_ARTIGO.has(url.hostname.toLowerCase()) || (hostSite !== null && url.hostname.toLowerCase() === hostSite);
  } catch {
    return false;
  }
}

function urlCanonicaArtigoValida(valor: string) {
  if (!valor) return true;
  try {
    const url = new URL(valor);
    if (url.protocol !== "https:" || url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    const hostSite = hostSiteConfigurado();
    return host === "corz.com.br" || host === "www.corz.com.br" || (hostSite !== null && host === hostSite);
  } catch {
    return false;
  }
}

const esquemaUtm = z.object({
  source: texto(200),
  medium: texto(200),
  campaign: texto(200),
  term: texto(200),
  content: texto(200),
  utm_source: texto(200),
  utm_medium: texto(200),
  utm_campaign: texto(200),
  utm_term: texto(200),
  utm_content: texto(200),
}).optional();

export const esquemaLead = z.object({
  nome: nomePublico,
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("E-mail inválido.")
    .max(180),
  telefone: texto(40),
  empresa: texto(160),
  cargo: texto(120),
  interesse: texto(120),
  mensagem: z
    .string()
    .trim()
    .max(4000, "Mensagem muito longa.")
    .optional(),
  origem: z
    .enum(["CONTATO", "DIAGNOSTICO", "SUPORTE", "MATERIAL", "NEWSLETTER"])
    .default("CONTATO"),
  pagina: texto(300),
  utm: esquemaUtm,
  /**
   * Campo-armadilha. Formulário legítimo nunca preenche. Bot preenche
   * quase sempre — é o filtro mais barato e menos invasivo que existe,
   * e não exige captcha de terceiro nem cookie extra.
   */
  site: z.string().max(0).optional(),
});

export type EntradaLead = z.infer<typeof esquemaLead>;

export const esquemaLeadChecklist = esquemaLead.pick({
  nome: true,
  email: true,
  telefone: true,
  site: true,
}).extend({
  tipo: z.literal("MATERIAL"),
  origem: z.literal("CHECKLIST"),
  empresa: z.string().trim().min(1).max(160),
  cargo: z.string().trim().min(1).max(120),
  unidades: z.enum(["1 a 5", "6 a 20", "21 a 50", "51 a 200", "Mais de 200"]),
  aceite: z.literal(true),
  utm: z.object({
    source: texto(200),
    medium: texto(200),
    campaign: texto(200),
    term: texto(200),
    content: texto(200),
  }).optional(),
});

export const esquemaLeadMaterial = esquemaLeadChecklist.omit({ tipo: true, utm: true }).extend({
  origem: z.literal("MATERIAL"),
  materialId: z.string().trim().min(1).max(80),
  pagina: esquemaLead.shape.pagina,
  utm: esquemaLead.shape.utm,
});

/** Áreas para candidatura no "Trabalhe conosco". */
export const AREAS_CANDIDATURA = [
  "Suporte técnico",
  "Comercial",
  "Técnico de campo",
  "Analista de redes e infraestrutura",
  "Analista de cibersegurança",
  "NOC e monitoramento",
  "Desenvolvedor",
  "Administrativo e financeiro",
  "Marketing",
  "Outra área",
] as const;

const linkOpcional = z
  .string()
  .trim()
  .max(300, "Link muito longo.")
  .transform((v) => (v === "" ? undefined : v))
  .optional();

export const esquemaCandidatura = z.object({
  nome: nomePublico,
  email: z.string().trim().toLowerCase().email("E-mail inválido.").max(180),
  telefone: texto(40),
  area: z.enum(AREAS_CANDIDATURA, { message: "Escolha uma área." }),
  linkedin: linkOpcional,
  instagram: linkOpcional,
  mensagem: z.string().trim().max(4000, "Mensagem muito longa.").optional(),
  site: z.string().max(0).optional(),
});

export const esquemaChamado = z.object({
  nome: nomePublico,
  email: z.string().trim().toLowerCase().email("E-mail inválido.").max(180),
  telefone: z.string().trim().min(8, "Informe um telefone.").max(40),
  empresa: z.string().trim().min(2, "Informe a empresa.").max(160),
  unidade: texto(160),
  criticidade: z.enum(["parada-total", "degradado", "duvida"]),
  categoria: z.enum(Object.keys(CATEGORIAS_CHAMADO) as (keyof typeof CATEGORIAS_CHAMADO)[]),
  descricao: z
    .string()
    .trim()
    .min(10, "Descreva o que está acontecendo.")
    .max(4000),
  site: z.string().max(0).optional(),
});

export const esquemaAssinatura = z.object({
  email: z.string().trim().toLowerCase().email("E-mail inválido.").max(180),
  nome: nomePublico.optional().or(z.literal("").transform(() => undefined)),
  site: z.string().max(0).optional(),
});

export const esquemaLogin = z.object({
  email: z.string().trim().toLowerCase().email("E-mail inválido.").max(180),
  senha: z.string().min(1, "Informe a senha.").max(200),
  codigo: z
    .string()
    .trim()
    .regex(/^\d{6}$|^[A-Za-z0-9-]{8,24}$/, "Código inválido.")
    .optional()
    .or(z.literal("")),
});

const FAQ_ITEM = z.object({
  pergunta: z.string().trim().min(3).max(240),
  resposta: z.string().trim().min(3).max(1200),
});

export const esquemaArtigo = z.object({
  titulo: z.string().trim().min(4, "Título muito curto.").max(200),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "O endereço só aceita letras minúsculas, números e hífen."
    )
    .max(200),
  subtitulo: texto(400),
  resumo: z
    .string()
    .trim()
    .min(20, "O resumo precisa de pelo menos 20 caracteres.")
    .max(400, "Resumo muito longo. O ideal é até 300 caracteres."),
  conteudo: z.string().min(1, "O artigo está vazio."),
  respostaCurta: z
    .string()
    .trim()
    .max(600)
    .optional()
    .or(z.literal("")),
  status: z.enum(["RASCUNHO", "EM_REVISAO", "AGENDADO", "PUBLICADO", "ARQUIVADO"]),
  materialId: z.union([z.uuid(), z.literal("")]).optional(),
  agendadoPara: z.string().datetime({ offset: true }).optional().or(z.literal("")),
  capaUrl: z
    .string()
    .trim()
    .max(600)
    .refine(urlImagemArtigoValida, "Informe uma URL HTTPS permitida ou um caminho de mídia do site.")
    .optional()
    .or(z.literal("")),
  capaAlt: texto(240),
  categoriaId: z.string().max(60).optional().or(z.literal("")),
  tags: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
  destaque: z.boolean().default(false),
  seoTitulo: texto(180),
  seoDescricao: z.string().trim().max(320).optional().or(z.literal("")),
  seoImagem: z
    .string()
    .trim()
    .max(600)
    .refine(urlImagemArtigoValida, "Informe uma URL HTTPS permitida ou um caminho de mídia do site.")
    .optional()
    .or(z.literal("")),
  canonical: z
    .string()
    .trim()
    .max(600)
    .refine(urlCanonicaArtigoValida, "A URL canônica deve usar HTTPS no domínio do site.")
    .optional()
    .or(z.literal("")),
  noindex: z.boolean().default(false),
  faq: z.array(FAQ_ITEM).max(12).default([]),
});

export type EntradaArtigo = z.infer<typeof esquemaArtigo>;

/** Converte erros do zod no formato que os formulários consomem. */
export function errosDe(erro: z.ZodError) {
  const mapa: Record<string, string> = {};
  for (const questao of erro.issues) {
    const chave = questao.path.join(".") || "geral";
    if (!mapa[chave]) mapa[chave] = questao.message;
  }
  return mapa;
}
