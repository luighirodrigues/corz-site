import assert from "node:assert/strict";
import test from "node:test";
import { validarBancoDeTeste } from "../integration/banco-teste";

test("aceita apenas PostgreSQL de loopback em banco e usuário dedicados a teste", () => {
  for (const host of ["127.0.0.1", "localhost", "[::1]"]) {
    const url = `postgresql://corz_teste:senha@${host}:5432/corz_teste`;
    assert.equal(validarBancoDeTeste(url), url);
  }
});

test("recusa conexão ausente, remota, fora de teste ou com parâmetros extras", () => {
  for (const url of [
    undefined,
    "postgres://corz_teste:senha@corz.com.br:5432/corz_teste",
    "postgres://corz_teste:senha@localhost:5432/corz",
    "postgres://postgres:senha@localhost:5432/corz_teste",
    "postgres://corz_teste:senha@localhost:5432/corz_teste?host=outro",
    "postgres://corz_teste:senha@localhost:5432/corz_teste%2Fcorz",
    "http://corz_teste:senha@localhost:5432/corz_teste",
  ]) {
    assert.throws(() => validarBancoDeTeste(url), /CORZ_TESTE_DATABASE_URL/);
  }
});
