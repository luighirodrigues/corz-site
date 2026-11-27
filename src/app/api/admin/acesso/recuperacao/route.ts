import { z } from "zod";
import { emailAcesso } from "@/lib/admin/dados-acesso";
import { solicitarRecuperacao } from "@/lib/admin/gestao";
import { bloqueioAcesso, concluirResgate, entradaResgate, origemAcessoPublico } from "@/lib/admin/rotas-acesso";
import { ipDoCliente, respostaJson } from "@/lib/requisicao";

export const runtime = "nodejs";

const entrada = z.union([z.strictObject({ email: emailAcesso }), entradaResgate]);

export async function POST(req: Request) {
  if (!(await origemAcessoPublico(req))) {
    return respostaJson({ ok: false, erro: "Origem inválida." }, 403);
  }
  const analise = entrada.safeParse(await req.json().catch(() => null));
  if (!analise.success) {
    return respostaJson({ ok: false, erro: "Confira os dados informados." }, 422);
  }
  if ("token" in analise.data) return concluirResgate("recuperacao", analise.data);

  const aceita = await solicitarRecuperacao(analise.data.email, await ipDoCliente());
  return aceita ? respostaJson({ ok: true }) : bloqueioAcesso();
}
