import { randomUUID } from "node:crypto";
import { and, eq, like, lt, or, sql } from "drizzle-orm";
import { db, esquema } from "@/db";
import type { Transacao } from "@/lib/admin/dados-acesso";
import type { Aviso } from "./email";

type AvisoPersistido = Omit<Aviso, "anexos">;
type Enviar = (aviso: AvisoPersistido) => Promise<boolean>;
const fila = esquema.notificacoes;

export async function enfileirarAviso(tx: Transacao, chave: string, aviso: AvisoPersistido) {
  await tx.insert(fila).values({ chave, aviso }).onConflictDoNothing();
}

export async function processarAviso(enviar: Enviar, chave?: string) {
  const reserva = randomUUID();
  const agora = new Date();
  const aviso = await db.transaction(async (tx) => {
    /* O checklist reencontra o caminho da caixa de entrada quando o SMTP
       volta. As demais notificações continuam com a regra anterior: só
       pendentes ou reservas expiradas — um aviso de chamado não pode ser
       reenviado silenciosamente a cada rodada do agendador. */
    const retentativaChecklist = and(
      like(fila.chave, "checklist:%"),
      eq(fila.estado, "falhou"),
      lt(fila.tentativas, 3),
      lt(fila.ultimaTentativaEm, new Date(agora.getTime() - 5 * 60_000)),
    );
    const [pendente] = await tx.select({ chave: fila.chave, aviso: fila.aviso }).from(fila)
      .where(and(
        chave ? eq(fila.chave, chave) : undefined,
        or(
          eq(fila.estado, "pendente"),
          and(eq(fila.estado, "processando"), lt(fila.reservaExpiraEm, agora)),
          retentativaChecklist,
        ),
      )).orderBy(fila.criadoEm).limit(1).for("update", { skipLocked: true });
    if (!pendente) return null;
    await tx.update(fila).set({
      estado: "processando",
      reserva,
      reservaExpiraEm: new Date(agora.getTime() + 5 * 60_000),
      ultimaTentativaEm: agora,
      tentativas: sql`${fila.tentativas} + 1`,
    }).where(eq(fila.chave, pendente.chave));
    return pendente;
  });
  if (!aviso) return null;

  let enviado = false;
  try {
    enviado = await enviar(aviso.aviso as AvisoPersistido);
  } finally {
    await db.update(fila).set({
      estado: enviado ? "enviado" : "falhou",
      enviadoEm: enviado ? new Date() : null,
      reserva: null,
      reservaExpiraEm: null,
    }).where(and(eq(fila.chave, aviso.chave), eq(fila.reserva, reserva)));
  }
  return enviado;
}

export async function reabrirAviso(chave: string) {
  const [aviso] = await db.update(fila).set({ estado: "pendente" })
    .where(and(eq(fila.chave, chave), eq(fila.estado, "falhou"))).returning({ chave: fila.chave });
  return Boolean(aviso);
}
