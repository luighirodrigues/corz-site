import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, esquema } from "@/db";
import { ErroAcesso, registrarAuditoria } from "@/lib/admin/dados-acesso";

const RASCUNHO = "bio.rascunho";
const PUBLICADA = "bio.publicada";
const config = esquema.configuracoes;

function destinoValido(destino: string) {
  if (/\s|[\u0000-\u001f\u007f]/u.test(destino)) return false;
  if (destino.startsWith("mailto:")) return z.email().safeParse(destino.slice(7)).success;
  if (destino.startsWith("tel:")) return /^tel:\+?[0-9]{7,15}$/.test(destino);
  if (!destino.startsWith("https://")) return false;
  const url = URL.parse(destino);
  return !!url && url.protocol === "https:" && !!url.hostname && !url.username && !url.password;
}

const esquemaLink = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,64}$/),
  titulo: z.string().trim().min(1).max(90),
  descricao: z.string().trim().max(240),
  destino: z.string().trim().max(2048),
  visivel: z.boolean(),
  tipo: z.enum(["normal", "destaque", "contato", "em-breve"]).default("normal"),
}).refine((link) => link.tipo === "em-breve" && !link.destino || destinoValido(link.destino), {
  path: ["destino"],
  message: "Use um endereço HTTPS, e-mail ou telefone válido.",
});

export const esquemaBio = z.object({
  titulo: z.string().trim().min(1).max(200),
  descricao: z.string().trim().min(1).max(500),
  aviso: z.string().trim().max(160),
  links: z.array(esquemaLink).max(30).refine((links) => new Set(links.map(({ id }) => id)).size === links.length),
});

const revisao = z.number().int().nonnegative();
export const esquemaRevisaoBio = z.object({ revisao });
export const esquemaRascunhoBio = esquemaRevisaoBio.extend({ conteudo: esquemaBio });
export type Bio = z.output<typeof esquemaBio>;
type Autor = { usuarioId: string; ip: string };

function link(id: string, titulo: string, descricao: string, destino: string, tipo: Bio["links"][number]["tipo"] = "normal") {
  return { id, titulo, descricao, destino, tipo, visivel: true };
}

const INICIAL = esquemaRascunhoBio.parse({
  revisao: 0,
  conteudo: {
    titulo: "A CORZ é referência em disponibilidade e continuidade operacional em ambientes críticos.",
    descricao: "Cuidamos da conectividade, da nuvem, da TI e da segurança de empresas com várias unidades. Um só responsável, no lugar de quatro fornecedores.",
    aviso: "Suporte 24 horas para clientes, todos os dias",
    links: [
      link("diagnostico", "Solicitar diagnóstico gratuito", "Analisamos a rede, a nuvem e a segurança das suas unidades e mostramos onde a operação corre risco de parar.", "https://corz.com.br/contato", "destaque"),
      link("comercial-whatsapp", "Falar com o comercial", "Fale com a equipe comercial pelo WhatsApp.", "https://wa.me/555330272698?text=Ol%C3%A1,%20tudo%20bem?%20Gostaria%20de%20falar%20com%20a%20equipe%20comercial!"),
      link("suporte-whatsapp", "Já sou cliente", "Fale com o suporte pelo WhatsApp, 24 horas por dia.", "https://wa.me/555330272698?text=Ol%C3%A1,%20tudo%20bem?%20J%C3%A1%20sou%20cliente%20e%20gostaria%20de%20entrar%20em%20contato%20com%20o%20suporte!"),
      link("solucoes", "Soluções da CORZ", "Conectividade, cloud, TI e cibersegurança.", "https://corz.com.br/solucoes"),
      link("site", "Visite o site", "corz.com.br", "https://corz.com.br/"),
      link("linkedin", "Siga a CORZ no LinkedIn", "Novidades, projetos e vagas da CORZ Tecnologia.", "https://www.linkedin.com/company/corztecnologia"),
      link("avaliar-google", "Avalie a CORZ no Google", "Sua avaliação ajuda outras empresas a nos encontrar.", "https://g.page/r/CY6maWEpxlfDEAI/review"),
      link("carreiras", "Trabalhe na CORZ", "Cadastre seu currículo no banco de talentos.", "https://corz.com.br/sobre/carreiras"),
      link("podcast", "Podcast da CORZ", "Estamos preparando os primeiros episódios.", "", "em-breve"),
      link("instagram", "Instagram", "", "https://www.instagram.com/corztecnologia/", "contato"),
      link("email", "contato@corz.com.br", "", "mailto:contato@corz.com.br", "contato"),
      link("telefone", "(53) 3027-2698", "", "tel:+555330272698", "contato"),
      link("mapa", "Av. Dom Joaquim, 1014, Três Vendas, Pelotas/RS", "", "https://www.google.com/maps/search/?api=1&query=Av.+Dom+Joaquim,+1014,+Tr%C3%AAs+Vendas,+Pelotas+-+RS,+96020-260", "contato"),
    ],
  },
});

async function lerDocumento(chave: string, banco: Pick<typeof db, "select"> = db) {
  const [linha] = await banco.select({ valor: config.valor }).from(config).where(eq(config.chave, chave));
  return linha ? esquemaRascunhoBio.parse(linha.valor) : INICIAL;
}

export async function lerRascunhoBio() {
  return lerDocumento(RASCUNHO);
}

export async function lerBioPublicada(): Promise<Bio> {
  const { conteudo } = process.env.DATABASE_URL ? await lerDocumento(PUBLICADA) : INICIAL;
  return { ...conteudo, links: conteudo.links.filter(({ visivel }) => visivel) };
}

export async function inicializarBio() {
  await db.insert(config).values([RASCUNHO, PUBLICADA].map((chave) => ({ chave, valor: INICIAL })))
    .onConflictDoNothing({ target: config.chave });
}

async function alterarBio(entrada: z.output<typeof esquemaRevisaoBio>, autor: Autor, conteudo?: Bio) {
  const chave = conteudo ? RASCUNHO : PUBLICADA;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${RASCUNHO}))`);
    const atual = await lerDocumento(RASCUNHO, tx);
    if (entrada.revisao !== atual.revisao) {
      throw new ErroAcesso("O rascunho foi atualizado. Recarregue a página para ver a revisão mais recente.", 409);
    }
    const valor = conteudo ? { revisao: atual.revisao + 1, conteudo } : atual;
    await tx.insert(config).values({ chave, valor })
      .onConflictDoUpdate({ target: config.chave, set: { valor, atualizadoEm: new Date() } });
    await registrarAuditoria({
      ...autor,
      acao: conteudo ? "salvar_rascunho_bio" : "publicar_bio",
      entidade: "bio",
      entidadeId: chave,
      detalhe: { revisao: valor.revisao },
    }, tx);
  });
}

export function salvarRascunhoBio(entrada: z.input<typeof esquemaRascunhoBio>, autor: Autor) {
  const dados = esquemaRascunhoBio.parse(entrada);
  return alterarBio(dados, autor, dados.conteudo);
}

export function publicarBio(entrada: z.input<typeof esquemaRevisaoBio>, autor: Autor) {
  return alterarBio(esquemaRevisaoBio.parse(entrada), autor);
}
