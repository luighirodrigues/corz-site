import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { db, esquema } from "@/db";

type Midia = typeof esquema.midias.$inferSelect;
type Visibilidade = Midia["visibilidade"];
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const LIMITE_MIDIA = 15 * 1024 * 1024;

function caminho(chave: string, visibilidade: Visibilidade) {
  if (!UUID.test(chave)) throw new Error("Identificador de mídia inválido.");
  return path.resolve(process.env.MIDIA_DIRETORIO ?? "var/midia", visibilidade, chave);
}

export async function lerMidia({ chave, visibilidade, tamanho }: Pick<Midia, "chave" | "visibilidade" | "tamanho">) {
  const bytes = await readFile(/* turbopackIgnore: true */ caminho(chave, visibilidade));
  if (bytes.length !== tamanho) throw new Error("Tamanho de mídia divergente.");
  return bytes;
}

export async function buscarMidia(id: string) {
  const [midia] = await db.select().from(esquema.midias).where(eq(esquema.midias.id, id));
  return midia ?? null;
}

export async function descartarMidia(midia: Pick<Midia, "id" | "chave" | "visibilidade">) {
  const removidas = await db.delete(esquema.midias).where(eq(esquema.midias.id, midia.id)).returning({ id: esquema.midias.id });
  if (removidas.length) await unlink(caminho(midia.chave, midia.visibilidade));
}

export async function cadastrarMidia({ bytes, nome, visibilidade, usuarioId, fixo, publicarUrl = true }: {
  bytes: Buffer; nome: string; visibilidade: Visibilidade; usuarioId?: string; fixo?: string; publicarUrl?: boolean;
}) {
  if (bytes.length < 1 || bytes.length > LIMITE_MIDIA) throw new Error("Tamanho de mídia inválido.");
  const id = fixo ?? randomUUID();
  const destino = caminho(id, visibilidade);
  if (fixo) {
    const existente = await buscarMidia(id);
    if (existente) {
      await lerMidia(existente);
      return existente;
    }
  }

  let metadados: { mime: string; largura?: number; altura?: number };
  if (visibilidade === "privada") {
    if (!/^%PDF-\d\.\d/.test(bytes.toString("ascii", 0, 8))) throw new Error("Envie um PDF válido.");
    metadados = { mime: "application/pdf" };
  } else {
    const img = sharp(bytes, { limitInputPixels: 20_000_000 });
    const original = await img.metadata();
    if (!["jpeg", "png", "webp"].includes(original.format || "") || (original.pages ?? 1) > 1) {
      throw new Error("Envie uma imagem JPEG, PNG ou WebP.");
    }
    const convertido = await img.rotate().resize({ width: 2_000, height: 2_000, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 90 }).toBuffer({ resolveWithObject: true });
    bytes = convertido.data;
    metadados = { mime: "image/webp", largura: convertido.info.width, altura: convertido.info.height };
  }
  await mkdir(path.dirname(destino), { recursive: true, mode: 0o700 });
  try {
    await writeFile(destino, bytes, { flag: "wx", mode: 0o600 });
  } catch (erro) {
    if (!fixo || !erro || typeof erro !== "object" || !("code" in erro) || erro.code !== "EEXIST") throw erro;
    if (!bytes.equals(await readFile(/* turbopackIgnore: true */ destino))) throw erro;
  }
  try {
    const [midia] = await db.insert(esquema.midias).values({
      id, chave: id, visibilidade, nome: nome.replace(/[\r\n"/\\]/g, "_").slice(0, 240),
      url: visibilidade === "publica" && publicarUrl ? `/api/midias/${id}` : "",
      tamanho: bytes.length, enviadoPor: usuarioId, ...metadados,
    }).onConflictDoNothing().returning();
    const salvo = midia ?? (fixo ? await buscarMidia(id) : null);
    if (!salvo) throw new Error("Não foi possível cadastrar a mídia.");
    return salvo;
  } catch (erro) {
    if (!fixo) await unlink(destino).catch(() => {});
    throw erro;
  }
}
