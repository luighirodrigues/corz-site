import { z } from "zod";
import { ErroAcesso } from "@/lib/admin/dados-acesso";
import { temPermissao } from "@/lib/admin/permissoes";
import { conferirCsrf, sessaoAtual } from "@/lib/auth";
import { esquemaMaterial, salvarMaterial } from "@/lib/materiais";
import { cadastrarMidia, descartarMidia, LIMITE_MIDIA } from "@/lib/midias";
import { ipDoCliente, mesmaOrigem, respostaJson } from "@/lib/requisicao";

export const runtime = "nodejs";

export function POST(req: Request) {
  return gravar(req, false);
}

export function PATCH(req: Request) {
  return gravar(req, true);
}

const LIMITE_CAPA = 3 * 1024 * 1024;

function lerArquivo(dados: FormData, campo: string, limite: number) {
  const arquivo = dados.get(campo);
  if (arquivo === null || (arquivo instanceof File && !arquivo.size && !arquivo.name)) return null;
  if (!(arquivo instanceof File) || !arquivo.size || arquivo.size > limite) {
    throw new ErroAcesso(`O ${campo} deve ter até ${limite / (1024 * 1024)} MB.`, 422);
  }
  return arquivo;
}

async function gravar(req: Request, atualizacao: boolean) {
  const sessao = await sessaoAtual();
  if (!sessao) return respostaJson({ ok: false, erro: "Não autenticado." }, 401);
  if (!temPermissao(sessao.cargo, "materiais:gerenciar") || !(await mesmaOrigem(req)) || !(await conferirCsrf(req))) {
    return respostaJson({ ok: false, erro: "Acesso negado." }, 403);
  }
  if (Number(req.headers.get("content-length")) > LIMITE_MIDIA + LIMITE_CAPA + 64 * 1024) {
    return respostaJson({ ok: false, erro: "Envie um PDF de até 15 MB e uma capa de até 3 MB." }, 413);
  }
  const dados = await req.formData().catch(() => null);
  const analise = esquemaMaterial.safeParse(dados && {
    id: dados.get("id") ?? undefined,
    slug: dados.get("slug"),
    titulo: dados.get("titulo"),
    descricao: dados.get("descricao"),
    tipo: dados.get("tipo"),
    paginas: dados.get("paginas"),
    status: dados.get("status"),
    telefoneObrigatorio: dados.get("telefoneObrigatorio") === "on",
    artigos: dados.getAll("artigos"),
  });
  if (!analise.success || Boolean(analise.data.id) !== atualizacao) {
    return respostaJson({ ok: false, erro: "Verifique os dados do material.", erros: analise.success ? {} : z.flattenError(analise.error).fieldErrors }, 422);
  }

  const novasMidias: Awaited<ReturnType<typeof cadastrarMidia>>[] = [];
  const usuarioId = sessao.usuarioId;

  async function cadastrar(arquivo: File | null, visibilidade: "publica" | "privada") {
    if (!arquivo) return undefined;
    try {
      const midia = await cadastrarMidia({
        bytes: Buffer.from(await arquivo.arrayBuffer()), nome: arquivo.name, visibilidade, usuarioId,
      });
      novasMidias.push(midia);
      return midia.id;
    } catch (erro) {
      if (erro instanceof Error && /^(Envie |Tamanho |Input buffer|Unsupported image)/.test(erro.message)) {
        throw new ErroAcesso(visibilidade === "publica" ? "Envie uma capa JPEG, PNG ou WebP válida." : "Envie um PDF válido.", 422);
      }
      throw erro;
    }
  }

  try {
    const arquivo = lerArquivo(dados!, "arquivo", LIMITE_MIDIA);
    const capa = lerArquivo(dados!, "capa", LIMITE_CAPA);
    const arquivoId = await cadastrar(arquivo, "privada");
    const capaId = await cadastrar(capa, "publica");
    const id = await salvarMaterial(analise.data, { arquivoId, capaId }, { usuarioId, ip: await ipDoCliente() });
    return respostaJson({ ok: true, id }, atualizacao ? 200 : 201);
  } catch (erro) {
    await Promise.allSettled(novasMidias.map(descartarMidia));
    if (erro instanceof ErroAcesso) return respostaJson({ ok: false, erro: erro.message }, erro.status);
    const causa = erro instanceof Error && erro.cause ? erro.cause : erro;
    if (causa && typeof causa === "object" && "code" in causa && causa.code === "23505") {
      return respostaJson({ ok: false, erro: "Já existe um material com esse endereço." }, 409);
    }
    return respostaJson({ ok: false, erro: "Não foi possível salvar o material. Tente novamente." }, 503);
  }
}
