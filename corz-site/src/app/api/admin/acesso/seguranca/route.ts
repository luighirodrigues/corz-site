import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, esquema } from "@/db";
import { bloquearChaves, ErroAcesso, gravarPolitica, lerPolitica, registrarAuditoria } from "@/lib/admin/dados-acesso";
import { administrar } from "@/lib/admin/rotas-acesso";

const permissao = "seguranca:gerenciar";
const politica = z.object({
  ocioMinutos: z.number().int().min(5).max(1440),
  tentativasPorEmail: z.number().int().min(3).max(20),
  retencaoCurriculosMeses: z.number().int().min(1).max(120),
  retencaoLeadsMeses: z.number().int().min(1).max(120),
});
const sessao = z.object({ id: z.string().uuid() });

export async function POST(req: Request) {
  return administrar(req, permissao, politica, (dados, autor) => db.transaction(async (transacao) => {
    await bloquearChaves(transacao, ["admin:politica"]);
    const anterior = await lerPolitica(transacao);
    await gravarPolitica(dados, transacao);
    await registrarAuditoria({
      ...autor, acao: "alterar_politica", entidade: "politica", entidadeId: "painel",
      detalhe: { de: anterior, para: dados },
    }, transacao);
  }), { exigirTotp: true });
}

export async function DELETE(req: Request) {
  return administrar(req, permissao, sessao, ({ id }, autor) => db.transaction(async (transacao) => {
    const [apagada] = await transacao.delete(esquema.sessoes).where(eq(esquema.sessoes.id, id))
      .returning({ usuarioId: esquema.sessoes.usuarioId });
    if (!apagada) throw new ErroAcesso("Sessão não encontrada.", 404);
    await registrarAuditoria({
      ...autor, acao: "revogar_sessao", entidade: "sessao", entidadeId: id,
      detalhe: { usuarioId: apagada.usuarioId },
    }, transacao);
  }));
}
