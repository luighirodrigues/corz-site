import { readFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { MATERIAL_SEMENTE } from "@/conteudo/materiais";
import { db, esquema } from "@/db";
import { cadastrarMidia } from "@/lib/midias";

export async function semearMateriais() {
  const { id, slug, titulo, descricao, tipo, paginas, arquivo, capa } = MATERIAL_SEMENTE;
  const [existente] = await db.select({ id: esquema.materiais.id }).from(esquema.materiais)
    .where(eq(esquema.materiais.slug, slug));
  if (existente) return existente.id;

  const pasta = path.resolve("src/conteudo/seed-materiais");
  const [pdf, foto] = await Promise.all([readFile(path.join(pasta, arquivo)), readFile(path.join(pasta, capa))]);
  const [midiaPdf, midiaCapa] = await Promise.all([
    cadastrarMidia({ bytes: pdf, nome: arquivo, visibilidade: "privada", fixo: "b12da13f-11de-40d9-8b3f-6d40a708d443" }),
    cadastrarMidia({ bytes: foto, nome: capa, visibilidade: "publica", fixo: "e8ed93e5-c63e-4216-b429-c1a42970ca6e" }),
  ]);
  const [salvo] = await db.insert(esquema.materiais).values({
    id, slug, titulo, descricao, tipo, paginas,
    status: "PUBLICADO", arquivoId: midiaPdf.id, capaId: midiaCapa.id,
  }).onConflictDoNothing({ target: esquema.materiais.slug }).returning({ id: esquema.materiais.id });
  if (salvo) return salvo.id;
  const [concorrente] = await db.select({ id: esquema.materiais.id }).from(esquema.materiais).where(eq(esquema.materiais.slug, slug));
  return concorrente.id;
}
