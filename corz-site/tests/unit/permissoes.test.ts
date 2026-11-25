import assert from "node:assert/strict";
import test from "node:test";
import { CARGOS, CARGO_NOMES, ehCargo, PERMISSOES, temPermissao } from "../../src/lib/admin/permissoes";

const cargos = {
  suporte: "Suporte",
  comercial: "Comercial",
  conteudo: "Conteúdo",
  agencia: "Agência",
  gerente: "Gerente",
  admin: "Administrador",
} as const;

// Colunas na mesma ordem dos cargos acima.
const matriz = {
  "chamados:ver":           [true,  false, false, false, true,  true],
  "chamados:responder":     [true,  false, false, false, true,  true],
  "leads:ver":              [false, true,  false, true,  true,  true],
  "leads:exportar":         [false, true,  false, false, true,  true],
  "leads:salesforce":       [false, true,  false, false, true,  true],
  "blog:editar":            [false, false, true,  true,  true,  true],
  "blog:publicar":          [false, false, true,  true,  true,  true],
  "materiais:gerenciar":    [false, false, true,  false, true,  true],
  "curriculos:ver":         [false, false, false, false, true,  true],
  "cartoes:gerenciar":      [false, false, false, false, true,  true],
  "usuarios:gerenciar":     [false, false, false, false, false, true],
  "integracoes:gerenciar":  [false, false, false, false, false, true],
  "seguranca:gerenciar":    [false, false, false, false, false, true],
  "bio:editar":             [false, false, true,  false, true,  true],
};

test("o catálogo corresponde aos cargos e permissões da matriz", () => {
  assert.deepEqual(CARGOS, Object.keys(cargos));
  assert.deepEqual(CARGO_NOMES, cargos);
  assert.deepEqual(Object.keys(PERMISSOES).sort(), Object.keys(matriz).sort());
});

for (const [indice, cargo] of Object.keys(cargos).entries()) {
  test(`aplica a matriz de permissões ao cargo ${cargo}`, () => {
    assert.equal(ehCargo(cargo), true);
    for (const [permissao, autorizados] of Object.entries(matriz)) {
      assert.equal(temPermissao(cargo, permissao), autorizados[indice], permissao);
    }
  });
}

const valoresDesconhecidos = [
  undefined,
  null,
  1,
  "desconhecido",
  "constructor",
  "__proto__",
];

test("nega cargos desconhecidos e valores que exigiriam coerção", () => {
  for (const cargo of [...valoresDesconhecidos, "ADMIN", ["admin"]]) {
    assert.equal(ehCargo(cargo), false);
    assert.equal(temPermissao(cargo, "usuarios:gerenciar"), false);
  }
});

test("nega permissões desconhecidas inclusive ao administrador", () => {
  for (const permissao of [...valoresDesconhecidos, ["usuarios:gerenciar"]]) {
    assert.equal(temPermissao("admin", permissao), false);
  }
});
