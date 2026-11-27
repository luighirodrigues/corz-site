import assert from "node:assert/strict";
import test from "node:test";
import { BLOCO_MATERIAL_EDITOR, dividirConteudoMaterial } from "../../src/lib/marcador-material";

test("insere o material no primeiro marcador e preserva todo o conteúdo", () => {
  assert.deepEqual(dividirConteudoMaterial(`<p>A</p>${BLOCO_MATERIAL_EDITOR}<p>B</p><!-- material --><p>C</p>`, true),
    ["<p>A</p>", "<p>B</p><p>C</p>"]);
});

test("remove marcadores de artigos sem material publicado", () => {
  assert.deepEqual(dividirConteudoMaterial(`<p>A</p>${BLOCO_MATERIAL_EDITOR}<p>B</p>`, false),
    ["<p>A</p><p>B</p>", null]);
});
