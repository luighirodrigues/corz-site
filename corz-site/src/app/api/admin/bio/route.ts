import { administrar } from "@/lib/admin/rotas-acesso";
import { esquemaRascunhoBio, esquemaRevisaoBio, publicarBio, salvarRascunhoBio } from "@/lib/bio";

export async function PATCH(req: Request) {
  return administrar(req, "bio:editar", esquemaRascunhoBio, salvarRascunhoBio);
}

export async function POST(req: Request) {
  return administrar(req, "bio:editar", esquemaRevisaoBio, publicarBio);
}
