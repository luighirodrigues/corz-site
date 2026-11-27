import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { eq, inArray } from "drizzle-orm";
import { db, esquema } from "../../src/db";
import {
  abrirChamado,
  buscarChamado,
  decidirOmnisystemChamado,
  limiteDiarioChamados,
  localizarAberturaChamado,
  registrarResposta,
  atualizarChamado,
  reenviarNotificacaoChamado,
} from "../../src/lib/chamados";
import { processarChamadoOmnisystem } from "../../src/lib/fila-omnisystem";
import { processarAviso } from "../../src/lib/notificacoes";

test("a fila de suporte mantém histórico em ordem e recupera falha de envio sem duplicar respostas", async () => {
  const id = randomUUID();
  const email = `suporte-${id}@example.test`;
  const chaveResposta = randomUUID();
  const dados = {
    nome: "Pessoa de Teste", email, telefone: "53999112233", empresa: "Empresa de Teste",
    unidade: "Unidade 14", criticidade: "parada-total", categoria: "tecnologia",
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

test("lê o limite diário de chamados do ambiente com padrão 4 e bloqueia excesso", async () => {
  assert.equal(limiteDiarioChamados({}), 4);
  assert.equal(limiteDiarioChamados({ CHAMADOS_LIMITE_DIARIO: "7" }), 7);
  assert.equal(limiteDiarioChamados({ CHAMADOS_LIMITE_DIARIO: "invalido" }), 4);

  const anterior = process.env.CHAMADOS_LIMITE_DIARIO;
  process.env.CHAMADOS_LIMITE_DIARIO = "2";
  const email = `limite-${randomUUID()}@example.test`;
  const ip = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
  const ids: string[] = [];
  try {
    for (let i = 0; i < 2; i++) {
      const aberto = await abrirChamado({
        nome: "Cliente Limite",
        email,
        telefone: "53999112233",
        empresa: "Empresa Limite",
        criticidade: "duvida",
        categoria: "tecnologia",
        descricao: "Solicitação dentro do limite diário configurado.",
      }, randomUUID(), ip);
      ids.push(aberto.id);
    }
    await assert.rejects(abrirChamado({
      nome: "Cliente Limite",
      email,
      telefone: "53999112233",
      empresa: "Empresa Limite",
      criticidade: "duvida",
      categoria: "tecnologia",
      descricao: "Terceira solicitação deve ser barrada pelo limite diário.",
    }, randomUUID(), ip), { status: 429 });
  } finally {
    if (anterior === undefined) delete process.env.CHAMADOS_LIMITE_DIARIO;
    else process.env.CHAMADOS_LIMITE_DIARIO = anterior;
    if (ids.length) {
      await db.delete(esquema.chamados).where(inArray(esquema.chamados.id, ids));
      await db.delete(esquema.notificacoes).where(inArray(esquema.notificacoes.chave, ids.map((id) => `chamado:abertura:${id}`)));
    }
  }
});

test("mantém em triagem, envia após aprovação humana com urgência mapeada e não repete resultado incerto", async () => {
  const requisicoes: unknown[] = [];
  const api = createServer(async (req, res) => {
    const partes: Buffer[] = [];
    for await (const parte of req) partes.push(parte);
    requisicoes.push(JSON.parse(Buffer.concat(partes).toString("utf8")));
    if (requisicoes.length === 2) {
      res.destroy();
      return;
    }
    res.writeHead(201, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ id: 42, cliente_id: 12 }));
  });
  await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
  const variaveis = {
    OMNISYSTEM_BASE_URL: `http://127.0.0.1:${(api.address() as AddressInfo).port}`,
    OMNISYSTEM_API_TOKEN: "token-apenas-do-teste",
  };
  const anteriores = Object.keys(variaveis).map((nome) => [nome, process.env[nome]] as const);
  Object.assign(process.env, variaveis);
  const chave = randomUUID();
  const autorId = randomUUID();
  const chamados: string[] = [];
  const dados = {
    nome: "Pessoa de Teste", email: `omnisystem-${chave}@example.test`, telefone: "53999112233", empresa: "Empresa de Teste",
    criticidade: "degradado", categoria: "telefonia-movel", descricao: "Não há conexão na unidade. Verifique a configuração.",
  } as const;
  try {
    await db.insert(esquema.usuarios).values({ id: autorId, nome: "Triagem Teste", email: `triagem-${autorId}@example.test`, senhaHash: "teste", cargoPainel: "suporte" });
    const vinculo = { clienteId: 12, documentoHash: "a".repeat(64), emailVerificado: false };
    const abertura = await abrirChamado(dados, chave, undefined, vinculo);
    chamados.push(abertura.id);
    assert.equal(abertura.integracao, "triagem");
    assert.equal((await localizarAberturaChamado(dados, chave, vinculo.documentoHash))?.id, abertura.id);
    await assert.rejects(localizarAberturaChamado(dados, chave, "b".repeat(64)), { status: 409 });

    assert.equal(await processarChamadoOmnisystem(abertura.id), "triagem");
    assert.equal(requisicoes.length, 0);

    await decidirOmnisystemChamado(abertura.id, autorId, "aprovar", "192.0.2.10");
    const [auditoria] = await db.select({ acao: esquema.logsAuditoria.acao, ip: esquema.logsAuditoria.ip })
      .from(esquema.logsAuditoria).where(eq(esquema.logsAuditoria.entidadeId, abertura.id));
    assert.deepEqual(auditoria, { acao: "aprovar_omnisystem", ip: "192.0.2.10" });
    await Promise.all([processarChamadoOmnisystem(abertura.id), processarChamadoOmnisystem(abertura.id)]);
    assert.deepEqual(requisicoes, [{
      titulo: "[Site — não verificado] Telefonia Móvel", descricao: dados.descricao,
      cliente_id: 12, origem: "API", tipo: "Incidente", urgencia: "Média",
    }]);
    const detalhe = await buscarChamado(abertura.id);
    assert.equal(detalhe?.chamado.omnisystemId, 42);
    assert.equal(detalhe?.chamado.omnisystemEstado, "enviado");

    const segunda = await abrirChamado(dados, randomUUID(), undefined, vinculo);
    chamados.push(segunda.id);
    await db.update(esquema.chamados).set({ omnisystemEstado: "pendente" }).where(eq(esquema.chamados.id, segunda.id));
    assert.equal(await processarChamadoOmnisystem(segunda.id), "triagem");
    assert.equal(requisicoes.length, 1);
    await decidirOmnisystemChamado(segunda.id, autorId, "aprovar", "192.0.2.10");
    assert.equal(await processarChamadoOmnisystem(segunda.id), "incerto");
    assert.equal(await processarChamadoOmnisystem(segunda.id), "incerto");
    assert.equal(requisicoes.length, 2);
  } finally {
    try {
      await db.delete(esquema.logsAuditoria).where(eq(esquema.logsAuditoria.usuarioId, autorId));
      if (chamados.length) {
        await db.delete(esquema.chamados).where(inArray(esquema.chamados.id, chamados));
        await db.delete(esquema.notificacoes).where(inArray(esquema.notificacoes.chave, chamados.map((id) => `chamado:abertura:${id}`)));
      }
      await db.delete(esquema.usuarios).where(eq(esquema.usuarios.id, autorId));
    } finally {
      for (const [nome, valor] of anteriores) {
        if (valor === undefined) delete process.env[nome];
        else process.env[nome] = valor;
      }
      await new Promise<void>((resolve) => api.close(() => resolve()));
    }
  }
});
