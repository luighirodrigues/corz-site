import { db, esquema } from "@/db";
import { esquemaCandidatura, errosDe } from "@/lib/validacao";
import { ipDoCliente, limitar, respostaJson, mesmaOrigem } from "@/lib/requisicao";
import { enviarAviso } from "@/lib/email";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Currículo: PDF ou Word, até 5 MB. */
const TIPOS = new Map([
  ["application/pdf", "pdf"],
  ["application/msword", "doc"],
  ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"],
]);
const LIMITE = 5 * 1024 * 1024;

const agora = () =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date());

export async function POST(req: Request) {
  if (!(await mesmaOrigem(req))) {
    return respostaJson({ ok: false, erro: "Origem não autorizada." }, 403);
  }

  const ip = await ipDoCliente();
  const taxa = limitar(`candidatura:${ip}`, { limite: 4, janelaMs: 10 * 60_000 });
  if (!taxa.permitido) {
    return respostaJson(
      { ok: false, erro: "Muitos envios seguidos. Tente novamente em alguns minutos." },
      429
    );
  }

  let formulario: FormData;
  try {
    formulario = await req.formData();
  } catch {
    return respostaJson({ ok: false, erro: "Requisição inválida." }, 400);
  }

  const campos = Object.fromEntries(
    [...formulario.entries()].filter(([, v]) => typeof v === "string")
  );
  const analise = esquemaCandidatura.safeParse(campos);
  const erros: Record<string, string> = analise.success
    ? {}
    : errosDe(analise.error as z.ZodError);

  const arquivo = formulario.get("curriculo");
  if (!(arquivo instanceof File) || arquivo.size === 0) {
    erros.curriculo = "Anexe seu currículo.";
  } else if (!TIPOS.has(arquivo.type)) {
    erros.curriculo = "Envie o currículo em PDF, DOC ou DOCX.";
  } else if (arquivo.size > LIMITE) {
    erros.curriculo = "O arquivo passa de 5 MB.";
  }

  if (!analise.success || Object.keys(erros).length) {
    return respostaJson({ ok: false, erros }, 422);
  }

  const dados = analise.data;
  if (dados.site) return respostaJson({ ok: true });

  const curriculo = arquivo as File;
  const extensao = TIPOS.get(curriculo.type)!;
  const conteudo = Buffer.from(await curriculo.arrayBuffer());

  const detalhes = [
    dados.linkedin && `LinkedIn: ${dados.linkedin}`,
    dados.instagram && `Instagram: ${dados.instagram}`,
    dados.mensagem,
  ]
    .filter(Boolean)
    .join("\n\n");

  /* Grava como lead de origem MATERIAL, a mesma que o formulário de
     carreiras já usava, quando há banco configurado. O currículo segue
     só por e-mail: o banco não guarda arquivo. */
  if (process.env.DATABASE_URL) {
    await db.insert(esquema.leads).values({
      nome: dados.nome,
      email: dados.email,
      telefone: dados.telefone,
      interesse: `Candidatura: ${dados.area}`,
      mensagem: detalhes || undefined,
      origem: "MATERIAL",
      pagina: "/sobre/carreiras",
      ip,
    });
  }

  const enviado = await enviarAviso({
    para: process.env.EMAIL_CANDIDATURAS || "contato@corz.com.br",
    assunto: `[Site] Candidatura — ${dados.area} — ${dados.nome}`,
    titulo: "Nova candidatura",
    resumo: `${dados.nome} se candidatou para ${dados.area}. O currículo está anexado.`,
    responderPara: dados.email,
    campos: [
      { rotulo: "Nome", valor: dados.nome },
      { rotulo: "E-mail", valor: dados.email },
      { rotulo: "Telefone", valor: dados.telefone },
      { rotulo: "Área", valor: dados.area },
      { rotulo: "LinkedIn", valor: dados.linkedin },
      { rotulo: "Instagram", valor: dados.instagram },
      { rotulo: "Mensagem", valor: dados.mensagem },
      { rotulo: "Recebido em", valor: agora() },
    ],
    anexos: [
      {
        nome: `curriculo-${dados.nome.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60)}.${extensao}`,
        conteudo,
        tipo: curriculo.type,
      },
    ],
  });

  /* Sem banco, o e-mail é o único registro: se ele falhou, a pessoa
     precisa saber que a candidatura não chegou. */
  if (!process.env.DATABASE_URL && !enviado) {
    return respostaJson(
      { ok: false, erro: "Não foi possível enviar agora. Tente novamente mais tarde." },
      503
    );
  }

  return respostaJson({ ok: true });
}
