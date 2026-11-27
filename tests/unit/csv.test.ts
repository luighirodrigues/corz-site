import assert from "node:assert/strict";
import test from "node:test";
import { csvSeguro } from "../../src/lib/csv";

test("campos do formulário são escapados e fórmulas saem como texto", () => {
  assert.equal(csvSeguro([["=1+1", " +1", "-1", "@ALGO", "CORZ \"teste\"", "a,b"]]),
    "\uFEFF\"'=1+1\",\"' +1\",\"'-1\",\"'@ALGO\",\"CORZ \"\"teste\"\"\",\"a,b\"\r\n");
});
