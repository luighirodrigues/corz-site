import { z } from "zod";
import { alterarConta, emailAcesso, nomeAcesso } from "@/lib/admin/dados-acesso";
import { convidarConta } from "@/lib/admin/gestao";
import { CARGOS } from "@/lib/admin/permissoes";
import { administrar } from "@/lib/admin/rotas-acesso";

const permissao = "usuarios:gerenciar";
const convite = z.object({
  nome: nomeAcesso,
  email: emailAcesso,
  cargo: z.enum(CARGOS),
});
const alteracao = z.object({
  id: z.string().uuid(),
  cargo: z.enum(CARGOS).optional(),
  ativo: z.boolean().optional(),
}).refine(({ cargo, ativo }) => cargo !== undefined || ativo !== undefined);

export async function POST(req: Request) {
  return administrar(req, permissao, convite, convidarConta, { exigirTotp: true });
}

export async function PATCH(req: Request) {
  return administrar(req, permissao, alteracao, ({ id, ...dados }, autor) => alterarConta({ id }, dados, autor), { exigirTotp: true });
}
