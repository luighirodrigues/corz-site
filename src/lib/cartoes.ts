import { eq, like, sql } from "drizzle-orm";
import QRCode from "qrcode";
import { crc32, deflateRawSync } from "node:zlib";
import { z } from "zod";
import { db, esquema } from "@/db";
import { ErroAcesso, registrarAuditoria } from "@/lib/admin/dados-acesso";
import { origensPublicas, PREFIXO_CARTOES } from "@/lib/dominios";
import { buscarMidia, lerMidia } from "@/lib/midias";

const reservados = new Set(["admin", "api", "bio", "bio-assets", "cartoes", "checklist", "lp", "marca", "me", "novo"]);
export const esquemaSlugCartao = z.string().min(1).max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .refine((slug) => !reservados.has(slug));

function texto(max: number) {
  return z.string().trim().max(max).refine((valor) => !/[\u0000-\u001f\u007f]/u.test(valor));
}

const url = z.string().trim().max(2048).refine((valor) => {
  if (!valor) return true;
  const destino = URL.parse(valor);
  return /^https:\/\//.test(valor) && !/[\s\u0000-\u001f\u007f]/u.test(valor) &&
    !!destino && destino.protocol === "https:" && !destino.username && !destino.password;
});

export function telefoneCartao(valor: string) {
  if (!/^\+?[\d\s().-]+$/.test(valor)) return "";
  const numeros = valor.replace(/\D/g, "");
  if (!valor.startsWith("+") && /^\d{10,11}$/.test(numeros)) return "+55" + numeros;
  return /^[1-9]\d{6,14}$/.test(numeros) ? "+" + numeros : "";
}

const telefone = texto(40).refine((valor) => !valor || !!telefoneCartao(valor));
export const esquemaDadosCartao = z.object({
  nome: texto(120).refine(Boolean),
  cargo: texto(120),
  empresa: texto(120).refine(Boolean),
  fotoId: z.uuid().nullable(),
  celular: telefone,
  telefoneFixo: telefone,
  email: texto(180).refine((valor) => !valor || z.email().safeParse(valor).success),
  endereco: texto(300),
  mapa: url,
  site: url,
  mensagemWhatsapp: texto(400),
  links: z.array(z.object({ titulo: texto(80).refine(Boolean), endereco: url.refine(Boolean) })).max(15),
  exibirVcard: z.boolean(),
  wifi: z.object({ rede: texto(64), senha: texto(64), seguranca: z.enum(["WPA", "WEP"]) }),
  pix: z.object({ chave: texto(77), nome: texto(80), cidade: texto(50) }),
});
export type DadosCartao = z.infer<typeof esquemaDadosCartao>;

const revisao = z.number().int().nonnegative();
const esquemaCartao = z.object({
  slug: esquemaSlugCartao,
  revisao,
  rascunho: esquemaDadosCartao,
  publicado: z.object({ revisao, dados: esquemaDadosCartao }).nullable(),
  ativo: z.boolean(),
});
export type Cartao = z.infer<typeof esquemaCartao>;
export const entradaSalvarCartao = z.object({
  slug: esquemaSlugCartao,
  anterior: esquemaSlugCartao.nullable(),
  revisao,
  dados: esquemaDadosCartao,
});
export const entradaPublicarCartao = z.object({
  slug: esquemaSlugCartao,
  revisao,
  ativo: z.boolean(),
});

type Autor = { usuarioId: string; ip: string };
const PREFIXO = "cartoes.";
const config = esquema.configuracoes;
const chave = (slug: string) => PREFIXO + slug;
const trava = sql.raw("select pg_advisory_xact_lock(hashtext('cartoes.'))");
type BancoLeitura = Pick<typeof db, "select">;

export async function buscarCartao(slug: string, banco: BancoLeitura = db): Promise<Cartao | null> {
  if (!esquemaSlugCartao.safeParse(slug).success) return null;
  const [linha] = await banco.select({ valor: config.valor }).from(config).where(eq(config.chave, chave(slug)));
  return linha ? esquemaCartao.parse(linha.valor) : null;
}

export async function buscarCartaoPublico(slug: string) {
  return process.env.DATABASE_URL ? buscarCartao(slug) : null;
}

export async function listarCartoes() {
  const linhas = await db.select({ valor: config.valor }).from(config).where(like(config.chave, PREFIXO + "%"));
  return linhas.map(({ valor }) => esquemaCartao.parse(valor))
    .sort((a, b) => a.rascunho.nome.localeCompare(b.rascunho.nome, "pt-BR"));
}

export async function inicializarCartao(slug: string, dados: DadosCartao) {
  const valor = esquemaCartao.parse({ slug, revisao: 0, rascunho: dados, publicado: { revisao: 0, dados }, ativo: true });
  await db.insert(config).values({ chave: chave(slug), valor }).onConflictDoNothing({ target: config.chave });
}

function conferirRevisao(cartao: Cartao | null, esperada: number): asserts cartao is Cartao {
  if (!cartao) throw new ErroAcesso("Cartão não encontrado.", 404);
  if (cartao.revisao !== esperada) {
    throw new ErroAcesso("Este cartão foi alterado. Recarregue a página e tente novamente.", 409);
  }
}

export async function salvarCartao({ slug, anterior, revisao, dados }: z.infer<typeof entradaSalvarCartao>, autor: Autor) {
  if (dados.fotoId) {
    const midia = await buscarMidia(dados.fotoId);
    if (!midia || midia.visibilidade !== "publica" || !midia.mime.startsWith("image/")) {
      throw new ErroAcesso("Selecione uma imagem válida.", 422);
    }
  }
  await db.transaction(async (tx) => {
    await tx.execute(trava);
    const atual = anterior ? await buscarCartao(anterior, tx) : null;
    if (anterior) conferirRevisao(atual, revisao);
    if (atual?.publicado && anterior !== slug) {
      throw new ErroAcesso("O endereço de um cartão publicado é permanente.", 409);
    }
    const valor: Cartao = {
      slug, revisao: (atual?.revisao ?? 0) + 1, rascunho: dados,
      publicado: atual?.publicado ?? null, ativo: atual?.ativo ?? false,
    };
    if (anterior !== slug) {
      const inserido = await tx.insert(config).values({ chave: chave(slug), valor })
        .onConflictDoNothing({ target: config.chave }).returning({ chave: config.chave });
      if (!inserido.length) throw new ErroAcesso("Este endereço já está reservado.", 409);
      if (anterior) await tx.delete(config).where(eq(config.chave, chave(anterior)));
    } else {
      await tx.update(config).set({ valor, atualizadoEm: new Date() }).where(eq(config.chave, chave(slug)));
    }
    await registrarAuditoria({
      ...autor, acao: atual ? "salvar_rascunho_cartao" : "criar_cartao",
      entidade: "cartao", entidadeId: slug, detalhe: { revisao: valor.revisao },
    }, tx);
  });
}

export async function publicarCartao({ slug, revisao, ativo }: z.infer<typeof entradaPublicarCartao>, autor: Autor) {
  await db.transaction(async (tx) => {
    await tx.execute(trava);
    const atual = await buscarCartao(slug, tx);
    conferirRevisao(atual, revisao);
    if (!ativo && !atual.publicado) throw new ErroAcesso("Publique o cartão antes de desativá-lo.", 409);
    const valor: Cartao = {
      ...atual, revisao: revisao + 1, ativo,
      publicado: ativo ? { revisao, dados: atual.rascunho } : atual.publicado,
    };
    await tx.update(config).set({ valor, atualizadoEm: new Date() }).where(eq(config.chave, chave(slug)));
    await registrarAuditoria({
      ...autor, acao: ativo ? "publicar_cartao" : "desativar_cartao",
      entidade: "cartao", entidadeId: slug, detalhe: { revisao: valor.revisao },
    }, tx);
  });
}

export function urlCartao(slug: string) {
  return new URL(PREFIXO_CARTOES + "/" + slug, origensPublicas().site).href;
}

export const ROBOTS_CARTAO = "noindex, nofollow, noarchive, nosnippet, noimageindex";

export async function fotoCartao(id: string) {
  const midia = await buscarMidia(id);
  if (!midia || midia.visibilidade !== "publica" || !midia.mime.startsWith("image/")) return null;
  return { bytes: await lerMidia(midia), mime: midia.mime };
}

export function gerarQrCartao(url: string, formato: "svg" | "png") {
  const opcoes = { errorCorrectionLevel: "M", width: 1024, margin: 4 } as const;
  return formato === "svg" ? QRCode.toString(url, { ...opcoes, type: "svg" }) : QRCode.toBuffer(url, opcoes);
}

export function atalhosCartao(dados: DadosCartao) {
  const whatsapp = telefoneCartao(dados.celular || dados.telefoneFixo).slice(1);
  const mapa = dados.mapa || (dados.endereco && "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(dados.endereco));
  return [
    whatsapp && { titulo: "WhatsApp", endereco: "https://wa.me/" + whatsapp + (dados.mensagemWhatsapp ? "?text=" + encodeURIComponent(dados.mensagemWhatsapp) : "") },
    dados.celular && { titulo: "Ligar para o celular", endereco: "tel:" + telefoneCartao(dados.celular) },
    dados.telefoneFixo && { titulo: "Ligar para o telefone fixo", endereco: "tel:" + telefoneCartao(dados.telefoneFixo) },
    dados.email && { titulo: "Enviar e-mail", endereco: "mailto:" + dados.email },
    mapa && { titulo: "Como chegar", endereco: mapa },
  ].filter((link) => link !== "");
}

export async function qrWifiCartao({ rede, senha, seguranca }: DadosCartao["wifi"]) {
  const escapar = (valor: string) => valor.replace(/[\\;,:"]/g, "\\$&");
  const conteudo = "WIFI:T:" + (senha ? seguranca : "nopass") + ";S:" + escapar(rede) + ";P:" + escapar(senha) + ";;";
  return QRCode.toBuffer(conteudo, { width: 320, margin: 4 });
}

export function statusCartao(cartao: Cartao) {
  return cartao.publicado ? (cartao.ativo ? "Publicado" : "Desativado") : "Rascunho";
}

function escaparVCard(texto: string) {
  return texto.replace(/\\/g, "\\\\").replace(/[\r\n]+/g, "\\n").replace(/[;,]/g, "\\$&");
}

function dobrarVCard(linha: string) {
  let saida = "";
  let bytes = 0;
  for (const caractere of linha) {
    const tamanho = Buffer.byteLength(caractere);
    if (bytes + tamanho > 75) {
      saida += "\r\n ";
      bytes = 1;
    }
    saida += caractere;
    bytes += tamanho;
  }
  return saida;
}

export function gerarVCard(dados: DadosCartao, endereco: string) {
  const campos = [
    "BEGIN:VCARD", "VERSION:3.0", "FN:" + escaparVCard(dados.nome),
    "N:;" + escaparVCard(dados.nome) + ";;;", "ORG:" + escaparVCard(dados.empresa),
    dados.cargo && "TITLE:" + escaparVCard(dados.cargo),
    dados.celular && "TEL;TYPE=CELL:" + telefoneCartao(dados.celular),
    dados.telefoneFixo && "TEL;TYPE=WORK,VOICE:" + telefoneCartao(dados.telefoneFixo),
    dados.email && "EMAIL;TYPE=WORK:" + escaparVCard(dados.email),
    dados.endereco && "ADR;TYPE=WORK:;;" + escaparVCard(dados.endereco) + ";;;;",
    "URL:" + endereco, dados.site && "URL;TYPE=WORK:" + dados.site,
    "END:VCARD",
  ];
  return campos.filter(Boolean).map(dobrarVCard).join("\r\n") + "\r\n";
}

export function criarZip(arquivos: Record<string, string | Buffer>) {
  const locais: Buffer[] = [];
  const diretorio: Buffer[] = [];
  let posicao = 0;
  for (const [caminho, conteudo] of Object.entries(arquivos)) {
    const nome = Buffer.from(caminho);
    const original = Buffer.isBuffer(conteudo) ? conteudo : Buffer.from(conteudo);
    const comprimido = deflateRawSync(original);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(33, 12);
    local.writeUInt32LE(crc32(original), 14);
    local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(original.length, 22);
    local.writeUInt16LE(nome.length, 26);
    locais.push(local, nome, comprimido);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20, 4);
    local.copy(central, 6, 4, 28);
    central.writeUInt32LE(posicao, 42);
    diretorio.push(central, nome);
    posicao += local.length + nome.length + comprimido.length;
  }
  const indice = Buffer.concat(diretorio);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50);
  fim.writeUInt16LE(diretorio.length / 2, 8);
  fim.writeUInt16LE(diretorio.length / 2, 10);
  fim.writeUInt32LE(indice.length, 12);
  fim.writeUInt32LE(posicao, 16);
  return Buffer.concat([...locais, indice, fim]);
}
