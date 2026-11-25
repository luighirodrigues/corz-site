import { administrar } from "@/lib/admin/rotas-acesso";
import { entradaPublicarCartao, entradaSalvarCartao, publicarCartao, salvarCartao } from "@/lib/cartoes";

export async function PATCH(req: Request) {
  return administrar(req, "cartoes:gerenciar", entradaSalvarCartao, salvarCartao);
}

export async function POST(req: Request) {
  return administrar(req, "cartoes:gerenciar", entradaPublicarCartao, publicarCartao);
}
