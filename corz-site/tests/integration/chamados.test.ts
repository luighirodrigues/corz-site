import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq, inArray } from "drizzle-orm";
import { db, esquema } from "../../src/db";
import { abrirChamado, buscarChamado, registrarResposta, atualizarChamado, reenviarNotificacaoChamado } from "../../src/lib/chamados";
import { processarAviso } from "../../src/lib/notificacoes";

test("a fila de suporte mantém histórico em ordem e recupera falha de envio sem duplicar respostas", async () => {
  const id = randomUUID();
  const email = `suporte-${id}@example.test`;
  const chaveResposta = randomUUID();
  const dados = {
    nome: "Pessoa de Teste", email, telefone: "53999112233", empresa: "Empresa de Teste",
    unidade: "Unidade 14", criticidade: "parada-total", categoria: "conectividade",
    descricao: "O link está indisponível desde a abertura da unidade.",
  } as const;
  try {
    await db.insert(esquema.usuarios).values({ id, nome: "Suporte Teste", email, senhaHash: "teste", cargoPainel: "suporte" });
    const [abertura, repeticao] = await Promise.all([
      abrirChamado(dados, id), abrirChamado(dados, id),
    ]);
    assert.match(abertura.protocolo, /^CZ-[A-Z0-9]{6}$/);
    assert.equal(repeticao.protocolo, abertura.protocolo);
    await atualizarChamado(abertura.id, id, { status: "em_atendimento", responsavelId: id });
    const resposta = { mensagem: "O técnico está verificando o link.", chaveEnvio: chaveResposta };
    const chaves = await Promise.all([
      registrarResposta(abertura.id, id, resposta), registrarResposta(abertura.id, id, resposta),
    ]);
    assert.equal(chaves[0], chaves[1]);
    assert.equal(await processarAviso(async () => false, chaves[0]), false);
    assert.equal(await reenviarNotificacaoChamado(abertura.id, chaveResposta), chaves[0]);
    assert.equal(await processarAviso(async (aviso) => {
      assert.equal(aviso.para, email);
      assert.ok(aviso.campos.some((campo) => campo.valor === resposta.mensagem));
      return true;
    }, chaves[0]), true);
    const detalhe = await buscarChamado(abertura.id);
    assert.ok(detalhe);
    assert.equal(detalhe.chamado.responsavelId, id);
    assert.equal(detalhe.chamado.status, "em_atendimento");
    assert.deepEqual(detalhe.eventos.map((evento) => evento.tipo), ["abertura", "atualizacao", "resposta"]);
    assert.equal(detalhe.eventos.at(-1)?.notificacaoEstado, "enviado");
  } finally {
    const registros = await db.select({ id: esquema.chamados.id }).from(esquema.chamados).where(eq(esquema.chamados.email, email));
    const chamadoIds = registros.map((chamado) => chamado.id);
    if (chamadoIds.length) {
      await db.delete(esquema.chamados).where(inArray(esquema.chamados.id, chamadoIds));
      await db.delete(esquema.notificacoes).where(inArray(esquema.notificacoes.chave, [
        ...chamadoIds.map((chamadoId) => `chamado:abertura:${chamadoId}`),
        `chamado:resposta:${chaveResposta}`,
      ]));
    }
    await db.delete(esquema.usuarios).where(eq(esquema.usuarios.id, id));
  }
});
