import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq, inArray } from "drizzle-orm";
import { db, esquema } from "../../src/db";

test("salva o rascunho sem expor alterações e publica a revisão em ordem", async () => {
  const bio = await import("../../src/lib/bio");
  const chaves = ["bio.rascunho", "bio.publicada"];
  const antigas = await db.select().from(esquema.configuracoes).where(inArray(esquema.configuracoes.chave, chaves));
  const id = randomUUID();
  const autor = { usuarioId: id, ip: "127.0.0.1" };
  await db.insert(esquema.usuarios).values({ id, nome: "Editora de teste", email: `${id}@example.test`, senhaHash: "não usada" });
  try {
    const antes = await bio.lerBioPublicada();
    const rascunho = await bio.lerRascunhoBio();
    const titulo = `Revisão ${id}`;
    const links = [
      { id: "segundo", titulo: "Segundo", descricao: "", destino: "https://example.test/segundo", visivel: true },
      { id: "oculto", titulo: "Oculto", descricao: "", destino: "https://example.test/oculto", visivel: false },
      { id: "primeiro", titulo: "Primeiro", descricao: "", destino: "https://example.test/primeiro", visivel: true },
    ];
    await bio.salvarRascunhoBio({ revisao: rascunho.revisao, conteudo: { ...rascunho.conteudo, titulo, links } }, autor);
    assert.deepEqual(await bio.lerBioPublicada(), antes);
    await assert.rejects(bio.publicarBio({ revisao: rascunho.revisao }, autor), /recarregue/i);
    const novaRevisao = (await bio.lerRascunhoBio()).revisao;
    await bio.publicarBio({ revisao: novaRevisao }, autor);
    const publicada = await bio.lerBioPublicada();
    assert.equal(publicada.titulo, titulo);
    assert.deepEqual(publicada.links.map(({ id }) => id), ["segundo", "primeiro"]);
    const eventos = await db.select().from(esquema.logsAuditoria).where(eq(esquema.logsAuditoria.usuarioId, id));
    assert.deepEqual(eventos.map(({ acao }) => acao).sort(), ["publicar_bio", "salvar_rascunho_bio"]);
  } finally {
    await db.transaction(async (tx) => {
      await tx.delete(esquema.configuracoes).where(inArray(esquema.configuracoes.chave, chaves));
      if (antigas.length) await tx.insert(esquema.configuracoes).values(antigas);
      await tx.delete(esquema.logsAuditoria).where(eq(esquema.logsAuditoria.usuarioId, id));
      await tx.delete(esquema.usuarios).where(eq(esquema.usuarios.id, id));
    });
  }
});

test("valida destinos e aceita os canais usados na bio", async () => {
  const { esquemaBio, lerRascunhoBio } = await import("../../src/lib/bio");
  const { conteudo } = await lerRascunhoBio();
  const link = conteudo.links[0];
  assert.ok(link);
  for (const destino of ["javascript:alert(1)", "//example.test", "https://usuario:senha@example.test", "tel:abc"]) {
    assert.equal(esquemaBio.safeParse({ ...conteudo, links: [{ ...link, destino }] }).success, false, destino);
  }
  for (const destino of ["https://corz.com.br/contato", "mailto:contato@corz.com.br", "tel:+555330272698"]) {
    assert.ok(esquemaBio.safeParse({ ...conteudo, links: [{ ...link, destino }] }).success, destino);
  }
});
