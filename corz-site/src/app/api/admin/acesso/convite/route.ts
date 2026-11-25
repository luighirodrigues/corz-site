import { concluirResgate, entradaResgate, origemAcessoPublico } from "@/lib/admin/rotas-acesso";
import { respostaJson } from "@/lib/requisicao";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!(await origemAcessoPublico(req))) {
    return respostaJson({ ok: false, erro: "Origem inválida." }, 403);
  }
  const analise = entradaResgate.safeParse(await req.json().catch(() => null));
  if (!analise.success) {
    return respostaJson({ ok: false, erro: "Abra o link do convite e informe uma senha de 12 a 200 caracteres." }, 422);
  }
  return concluirResgate("convite", analise.data);
}
