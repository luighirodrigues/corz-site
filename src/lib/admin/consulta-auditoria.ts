import { and, desc, eq } from "drizzle-orm";
import { db, esquema } from "@/db";

export function filtrosAuditoria(entrada: { usuarioId?: unknown; acao?: unknown }) {
  return {
    usuarioId: typeof entrada.usuarioId === "string" ? entrada.usuarioId.trim().slice(0, 64) : "",
    acao: typeof entrada.acao === "string" ? entrada.acao.trim().slice(0, 80) : "",
  };
}

export function consultarAuditoria(filtros: ReturnType<typeof filtrosAuditoria>, limite: number) {
  const log = esquema.logsAuditoria;
  const usuario = esquema.usuarios;
  return db.select({
    id: log.id,
    autor: usuario.nome,
    acao: log.acao,
    entidade: log.entidade,
    entidadeId: log.entidadeId,
    criadoEm: log.criadoEm,
  }).from(log).leftJoin(usuario, eq(log.usuarioId, usuario.id)).where(and(
    filtros.usuarioId ? eq(log.usuarioId, filtros.usuarioId) : undefined,
    filtros.acao ? eq(log.acao, filtros.acao) : undefined,
  )).orderBy(desc(log.criadoEm), desc(log.id)).limit(limite);
}
