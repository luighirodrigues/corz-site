import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { arquivoSftp } from "../../src/lib/sftp";

const configurar = Boolean(process.env.CORZ_TESTE_SFTP_PORTA);
const ambiente = () => ({
  SFTP_HOST: "127.0.0.1",
  SFTP_PORTA: process.env.CORZ_TESTE_SFTP_PORTA,
  SFTP_USUARIO: process.env.CORZ_TESTE_SFTP_USUARIO,
  SFTP_CHAVE_PRIVADA_BASE64: process.env.CORZ_TESTE_SFTP_CHAVE_PRIVADA_BASE64,
  SFTP_HOST_FINGERPRINT: process.env.CORZ_TESTE_SFTP_HOST_FINGERPRINT,
  SFTP_DIRETORIO: process.env.CORZ_TESTE_SFTP_DIRETORIO,
});

test("recusa identificador que não seja um UUID da aplicação", async () => {
  await assert.rejects(arquivoSftp.excluir("../outro", "final"), /Identificador/);
});

test("grava, promove, lê e exclui em um SFTP isolado", { skip: !configurar }, async () => {
  const env = ambiente();
  const id = randomUUID();
  const conteudo = Buffer.from("currículo fictício de teste");
  try {
    await arquivoSftp.gravarTemporario(id, conteudo, env);
    assert.equal(await arquivoSftp.tamanho(id, "temporario", env), conteudo.length);
    assert.equal(await arquivoSftp.tamanho(id, "final", env), null);
    await arquivoSftp.promover(id, env);
    assert.equal(await arquivoSftp.tamanho(id, "temporario", env), null);
    assert.deepEqual(await arquivoSftp.ler(id, conteudo.length, env), conteudo);
    await assert.rejects(arquivoSftp.ler(id, conteudo.length - 1, env), /Tamanho/);
    await arquivoSftp.excluir(id, "final", env);
    await arquivoSftp.excluir(id, "final", env);
    assert.equal(await arquivoSftp.tamanho(id, "final", env), null);
  } finally {
    await arquivoSftp.excluir(id, "temporario", env);
    await arquivoSftp.excluir(id, "final", env);
  }
});

test("recusa autenticar com fingerprint de host divergente", { skip: !configurar }, async () => {
  const env = { ...ambiente(), SFTP_HOST_FINGERPRINT: `SHA256:${Buffer.alloc(32).toString("base64").replace(/=$/, "")}` };
  await assert.rejects(arquivoSftp.tamanho(randomUUID(), "final", env));
});
