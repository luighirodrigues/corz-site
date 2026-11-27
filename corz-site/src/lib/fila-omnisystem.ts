import { and, eq, isNull, lt, notExists, or } from "drizzle-orm";
import { db, esquema } from "@/db";
import { CATEGORIA } from "@/lib/chamados";
import { criarChamadoOmnisystem, omnisystemAtivo, urgenciaOmnisystem } from "@/lib/omnisystem";

/**
 * Entrega dos chamados abertos no site ao Omnisystem.
 *
 * A criação remota não é idempotente, então cada registro só pode sair da
 * fila uma vez: a reserva `pendente → enviando` é um único UPDATE atômico e
 * o resultado sempre volta a ser lido do banco. Reserva expirada vira
 * `incerto` — nunca é reenviada às cegas, porque a ordem pode ter sido
 * criada antes de o processo cair.
 */

const chamados = esquema.chamados;
export type EstadoOmnisystem = (typeof esquema.estadoOmnisystemEnum.enumValues)[number];

/** Tempo máximo que um processo pode segurar o envio antes de ser considerado perdido. */
export const RESERVA_OMNISYSTEM_MS = 5 * 60_000;

async function lerEstado(id: string): Promise<EstadoOmnisystem | null> {
  const [registro] = await db.select({ estado: chamados.omnisystemEstado })
    .from(chamados).where(eq(chamados.id, id));
  return registro?.estado ?? null;
}

export async function processarChamadoOmnisystem(
  id: string,
  env: NodeJS.ProcessEnv = process.env,
  requisitar: typeof fetch = fetch,
): Promise<EstadoOmnisystem | null> {
  const [atual] = await db.select({
    estado: chamados.omnisystemEstado,
    clienteId: chamados.omnisystemClienteId,
    documentoHash: chamados.omnisystemDocumento,
    categoria: chamados.categoria,
    descricao: chamados.descricao,
    inicio: chamados.omnisystemInicio,
  }).from(chamados).where(eq(chamados.id, id));
  if (!atual || !atual.estado) return null;

  if (atual.estado === "enviando") {
    const expirado = !atual.inicio || Date.now() - atual.inicio.getTime() >= RESERVA_OMNISYSTEM_MS;
    if (!expirado) return "enviando";

    const [marcado] = await db.update(chamados).set({ omnisystemEstado: "incerto" })
      .where(and(
        eq(chamados.id, id),
        eq(chamados.omnisystemEstado, "enviando"),
        atual.inicio ? eq(chamados.omnisystemInicio, atual.inicio) : isNull(chamados.omnisystemInicio),
      ))
      .returning({ estado: chamados.omnisystemEstado });
    return marcado?.estado ?? await lerEstado(id);
  }

  if (atual.estado !== "pendente") return atual.estado;

  // Pendências criadas antes da triagem precisam passar pela aprovação humana.
  const logs = esquema.logsAuditoria;
  const aprovacao = db.select({ id: logs.id }).from(logs).where(and(
    eq(logs.acao, "aprovar_omnisystem"),
    eq(logs.entidade, "chamado"),
    eq(logs.entidadeId, id),
  ));
  const [triagem] = await db.update(chamados).set({
    omnisystemEstado: "triagem",
    atualizadoEm: new Date(),
  }).where(and(eq(chamados.id, id), eq(chamados.omnisystemEstado, "pendente"), notExists(aprovacao)))
    .returning({ estado: chamados.omnisystemEstado });
  if (triagem) return triagem.estado;

  /* Sem configuração completa não há POST: a pendência continua na fila
     para a próxima execução do agendador, quando o ambiente estiver certo. */
  if (!omnisystemAtivo(env) || !atual.clienteId || !atual.documentoHash) return "pendente";

  const [reserva] = await db.update(chamados).set({
    omnisystemEstado: "enviando",
    omnisystemInicio: new Date(),
    omnisystemErroHttp: null,
  }).where(and(
    eq(chamados.id, id),
    eq(chamados.omnisystemEstado, "pendente"),
  )).returning({
    inicio: chamados.omnisystemInicio,
    clienteId: chamados.omnisystemClienteId,
    emailVerificado: chamados.omnisystemEmailVerificado,
    criticidade: chamados.criticidade,
    categoria: chamados.categoria,
    descricao: chamados.descricao,
  });

  /* Outro processo reservou primeiro (ou finalizou): devolve o estado salvo. */
  if (!reserva?.inicio || !reserva.clienteId) return await lerEstado(id);
  const marca = reserva.inicio;

  let resultado: Awaited<ReturnType<typeof criarChamadoOmnisystem>>;
  try {
    resultado = await criarChamadoOmnisystem({
      titulo: CATEGORIA[reserva.categoria] ?? reserva.categoria,
      descricao: reserva.descricao,
      clienteId: reserva.clienteId,
      urgencia: urgenciaOmnisystem(reserva.criticidade),
      verificado: reserva.emailVerificado === true,
    }, env, requisitar);
  } catch {
    /* A configuração é validada antes do POST: nada foi enviado e a
       pendência pode ser tentada de novo sem risco de duplicidade. */
    await db.update(chamados).set({ omnisystemEstado: "pendente", omnisystemInicio: null })
      .where(and(
        eq(chamados.id, id),
        eq(chamados.omnisystemEstado, "enviando"),
        eq(chamados.omnisystemInicio, marca),
      ));
    return await lerEstado(id) ?? "pendente";
  }

  const [salvo] = await db.update(chamados).set({
    omnisystemEstado: resultado.estado,
    omnisystemId: resultado.estado === "enviado" ? resultado.id : null,
    omnisystemErroHttp: resultado.estado === "falhou" ? resultado.codigo : null,
    omnisystemInicio: resultado.estado === "incerto" ? marca : null,
  })
    .where(and(
      eq(chamados.id, id),
      eq(chamados.omnisystemEstado, "enviando"),
      eq(chamados.omnisystemInicio, marca),
    )).returning({ estado: chamados.omnisystemEstado });
  return salvo?.estado ?? await lerEstado(id);
}

export type ResumoFilaOmnisystem = {
  total: number;
  enviados: number;
  falhas: number;
  incertos: number;
  pendentes: number;
};

/** Processa um lote pequeno por execução do agendador. */
export async function processarFilaOmnisystem(
  limite = 4,
  env: NodeJS.ProcessEnv = process.env,
  requisitar: typeof fetch = fetch,
): Promise<ResumoFilaOmnisystem> {
  const tamanho = Math.min(Math.max(Math.trunc(limite) || 4, 1), 10);
  const reservaExpirada = new Date(Date.now() - RESERVA_OMNISYSTEM_MS);
  const candidatos = await db.select({ id: chamados.id }).from(chamados)
    .where(or(
      eq(chamados.omnisystemEstado, "pendente"),
      and(
        eq(chamados.omnisystemEstado, "enviando"),
        or(isNull(chamados.omnisystemInicio), lt(chamados.omnisystemInicio, reservaExpirada)),
      ),
    ))
    .orderBy(chamados.criadoEm)
    .limit(tamanho);

  const resumo: ResumoFilaOmnisystem = { total: 0, enviados: 0, falhas: 0, incertos: 0, pendentes: 0 };
  for (const { id } of candidatos) {
    resumo.total += 1;
    const estado = await processarChamadoOmnisystem(id, env, requisitar);
    if (estado === "enviado") resumo.enviados += 1;
    else if (estado === "falhou") resumo.falhas += 1;
    else if (estado === "incerto") resumo.incertos += 1;
    else if (estado === "pendente") resumo.pendentes += 1;
  }
  return resumo;
}
