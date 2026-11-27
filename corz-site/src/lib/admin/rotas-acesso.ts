import "server-only";
import { z } from "zod";
import { conferirCsrf, exigirTotpAtual, sessaoAtual } from "@/lib/auth";
import { ipDoCliente, mesmaOrigem, respostaJson } from "@/lib/requisicao";
import { ErroAcesso } from "./dados-acesso";
import { resgatarToken, senhaNova, tokenAcesso } from "./gestao";
import { temPermissao, type Permissao } from "./permissoes";

export async function administrar<T>(
  req: Request,
  permissao: Permissao,
  entrada: z.ZodType<T>,
  acao: (dados: T, autor: { usuarioId: string; ip: string }) => Promise<void>,
  opcoes?: { exigirTotp?: boolean }
) {
  const sessao = await sessaoAtual();
  if (!sessao) return respostaJson({ ok: false, erro: "Não autenticado." }, 401);
  if (!temPermissao(sessao.cargo, permissao) || !(await conferirCsrf(req))) {
    return respostaJson({ ok: false, erro: "Acesso negado." }, 403);
  }
  const bruto = await req.json().catch(() => null);
  const { codigo, ...corpo } = bruto && typeof bruto === "object" && !Array.isArray(bruto)
    ? (bruto as Record<string, unknown>)
    : { codigo: undefined };
  const analise = entrada.safeParse(bruto && typeof bruto === "object" && !Array.isArray(bruto) ? corpo : bruto);
  if (!analise.success) return respostaJson({ ok: false, erro: "Verifique os dados informados." }, 422);

  try {
    const ip = await ipDoCliente();
    if (opcoes?.exigirTotp) {
      await exigirTotpAtual(sessao, codigo, ip);
    }
    await acao(analise.data, { usuarioId: sessao.usuarioId, ip });
    return respostaJson({ ok: true });
  } catch (erro) {
    if (erro instanceof ErroAcesso) return respostaJson({ ok: false, erro: erro.message }, erro.status);
    throw erro;
  }
}

export async function origemAcessoPublico(req: Request) {
  return req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() === "application/json" && await mesmaOrigem(req);
}

export const entradaResgate = z.strictObject({ token: tokenAcesso, senha: senhaNova });

export function bloqueioAcesso() {
  return respostaJson({ ok: false, erro: "Muitas tentativas. Aguarde 15 minutos." }, 429);
}

export async function concluirResgate(
  tipo: "convite" | "recuperacao",
  { token, senha }: z.infer<typeof entradaResgate>,
) {
  const resultado = await resgatarToken(tipo, token, senha, await ipDoCliente());
  if (resultado === "bloqueado") return bloqueioAcesso();
  if (resultado === "invalido") {
    return respostaJson({ ok: false, erro: "Link inválido, expirado ou já utilizado." }, 410);
  }
  return respostaJson({ ok: true });
}
