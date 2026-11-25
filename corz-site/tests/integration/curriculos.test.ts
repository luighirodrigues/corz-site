import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq } from "drizzle-orm";
import { db, esquema } from "../../src/db";
import { candidaturaAvisoChave, excluirCandidatura, gravarCandidatura, tipoCurriculo } from "../../src/lib/candidaturas";
import { processarAviso, reabrirAviso } from "../../src/lib/notificacoes";

test("valida formato do currículo além do MIME", () => {
  const pdf = Buffer.from("%PDF-1.7\n%currículo fictício\n%%EOF");
  assert.equal(tipoCurriculo("curriculo.pdf", "application/pdf", pdf), "pdf");
  assert.equal(tipoCurriculo("curriculo.pdf", "application/pdf", Buffer.from("texto")), null);
  assert.equal(tipoCurriculo("curriculo.docx", "application/pdf", pdf), null);
});

test("retoma a candidatura e a exclusão após falhas parciais no SFTP", async () => {
  const chave = randomUUID();
  const chaveComAviso = randomUUID();
  const autor = randomUUID();
  const arquivos = new Map<string, Buffer>();
  const dados = { nome: "Pessoa de Teste", email: "curriculo@example.test", area: "Comercial" as const };
  const conteudo = Buffer.from("%PDF-1.7\n%currículo fictício\n%%EOF");
  let falhar = true;
  let falharNaExclusao = false;
  const armazenamento = {
    async tamanho(id: string, variante: string) { return arquivos.get(`${id}:${variante}`)?.length ?? null; },
    async gravarTemporario(id: string, bytes: Buffer) { arquivos.set(`${id}:temporario`, bytes); },
    async promover(id: string) {
      arquivos.set(`${id}:final`, arquivos.get(`${id}:temporario`)!);
      arquivos.delete(`${id}:temporario`);
      if (falhar) {
        falhar = false;
        throw new Error("Interrupção após promoção");
      }
    },
    async ler(id: string) { return arquivos.get(`${id}:final`)!; },
    async excluir(id: string, variante: string) {
      if (falharNaExclusao && variante === "final") throw new Error("SFTP indisponível");
      arquivos.delete(`${id}:${variante}`);
    },
  };
  let id: string | undefined;
  let idComAviso: string | null = null;
  const config = esquema.configuracoes;
  const chaveConfig = "avisos_candidatura";
  const [anterior] = await db.select().from(config).where(eq(config.chave, chaveConfig));
  const configurar = async (ativo: boolean) => {
    const valor = { ativo, rh: "rh@example.test", outros: [] };
    await db.insert(config).values({ chave: chaveConfig, valor })
      .onConflictDoUpdate({ target: config.chave, set: { valor } });
  };
  try {
    await configurar(false);
    const entrada = { chave, dados, conteudo, extensao: "pdf" as const };
    await assert.rejects(gravarCandidatura(entrada, armazenamento), /Interrupção/);
    const [pendente] = await db.select().from(esquema.candidaturas).where(eq(esquema.candidaturas.chaveEnvio, chave));
    assert.equal(pendente?.estado, "pendente");
    id = pendente?.id;
    const retomada = await gravarCandidatura(entrada, armazenamento);
    assert.equal(retomada.id, id);
    const [confirmada] = await db.select().from(esquema.candidaturas).where(eq(esquema.candidaturas.chaveEnvio, chave));
    assert.equal(confirmada?.estado, "confirmada");
    assert.equal(arquivos.size, 1);
    const avisos = await db.select().from(esquema.notificacoes).where(eq(esquema.notificacoes.chave, candidaturaAvisoChave(retomada.id)));
    assert.equal(avisos.length, 0);
    await db.insert(esquema.usuarios).values({ id: autor, nome: "RH de teste", email: `${autor}@example.test`, senhaHash: "fixture", ativo: false });
    falharNaExclusao = true;
    await assert.rejects(excluirCandidatura(retomada.id, autor, armazenamento), /SFTP indisponível/);
    const [excluindo] = await db.select().from(esquema.candidaturas).where(eq(esquema.candidaturas.id, retomada.id));
    assert.equal(excluindo?.estado, "excluindo");
    assert.equal(arquivos.size, 1);
    falharNaExclusao = false;
    assert.equal(await excluirCandidatura(retomada.id, autor, armazenamento), true);
    assert.equal(arquivos.size, 0);
    assert.equal((await db.select().from(esquema.candidaturas).where(eq(esquema.candidaturas.id, retomada.id))).length, 0);

    await configurar(true);
    const comAviso = await gravarCandidatura({ ...entrada, chave: chaveComAviso }, armazenamento);
    idComAviso = comAviso.id;
    assert.ok(idComAviso && comAviso.aviso);
    assert.equal(await processarAviso(async () => false, comAviso.aviso), false);
    assert.deepEqual(await armazenamento.ler(idComAviso), conteudo);
    assert.equal((await gravarCandidatura({ ...entrada, chave: chaveComAviso }, armazenamento)).id, idComAviso);
    assert.equal(await reabrirAviso(comAviso.aviso), true);
    assert.equal(await processarAviso(async () => true, comAviso.aviso), true);
    const fila = await db.select().from(esquema.notificacoes).where(eq(esquema.notificacoes.chave, comAviso.aviso));
    assert.deepEqual(fila.map(({ estado, tentativas }) => ({ estado, tentativas })), [{ estado: "enviado", tentativas: 2 }]);
    assert.equal(arquivos.size, 1);
  } finally {
    if (id) await db.delete(esquema.notificacoes).where(eq(esquema.notificacoes.chave, candidaturaAvisoChave(id)));
    await db.delete(esquema.candidaturas).where(eq(esquema.candidaturas.chaveEnvio, chave));
    if (idComAviso) await db.delete(esquema.notificacoes).where(eq(esquema.notificacoes.chave, candidaturaAvisoChave(idComAviso)));
    await db.delete(esquema.candidaturas).where(eq(esquema.candidaturas.chaveEnvio, chaveComAviso));
    if (anterior) {
      await db.update(config).set({ valor: anterior.valor, atualizadoEm: anterior.atualizadoEm }).where(eq(config.chave, chaveConfig));
    } else {
      await db.delete(config).where(eq(config.chave, chaveConfig));
    }
    await db.delete(esquema.logsAuditoria).where(eq(esquema.logsAuditoria.usuarioId, autor));
    await db.delete(esquema.usuarios).where(eq(esquema.usuarios.id, autor));
  }
});
