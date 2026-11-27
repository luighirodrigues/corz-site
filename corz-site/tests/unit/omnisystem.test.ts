import assert from "node:assert/strict";
import test from "node:test";
import {
  buscarClienteOmnisystem,
  consultarClienteOmnisystem,
  criarChamadoOmnisystem,
  documentoOmnisystem,
  omnisystemAtivo,
  urgenciaOmnisystem,
} from "../../src/lib/omnisystem";

const ambiente = { OMNISYSTEM_BASE_URL: "http://127.0.0.1:5000", OMNISYSTEM_API_TOKEN: "token-de-teste" };

test("exige URL e token completos para ativar o Omnisystem", () => {
  assert.equal(omnisystemAtivo({}), false);
  assert.equal(omnisystemAtivo({ OMNISYSTEM_BASE_URL: "https://omnisystem.example.com" }), false);
  assert.equal(omnisystemAtivo({ OMNISYSTEM_API_TOKEN: "token" }), false);
  assert.equal(omnisystemAtivo(ambiente), true);
});

test("valida o formato do documento e preserva zeros à esquerda", () => {
  assert.equal(documentoOmnisystem("012.345.678-90"), "01234567890");
  assert.equal(documentoOmnisystem("01.234.567/0001-23"), "01234567000123");
  assert.equal(documentoOmnisystem("abc01234567890"), null);
  assert.equal(documentoOmnisystem(""), null);
});

test("recusa HTTP público para o Omnisystem e aceita loopback, RFC 1918 ou HTTPS", async () => {
  const publicoHttp = { OMNISYSTEM_BASE_URL: "http://sistemasuporte.corzti.net.br:5000", OMNISYSTEM_API_TOKEN: "token" };
  await assert.rejects(buscarClienteOmnisystem("01234567890", publicoHttp, async () => assert.fail("não deve chamar fetch")));
  await assert.rejects(criarChamadoOmnisystem({ titulo: "Teste", descricao: "Teste", clienteId: 1 }, publicoHttp, async () => assert.fail("não deve chamar fetch")));

  for (const base of ["http://127.servico.example.test", "http://fcab"]) {
    await assert.rejects(
      buscarClienteOmnisystem("01234567890", { ...ambiente, OMNISYSTEM_BASE_URL: base }, async () => Response.json([])),
      /URL do Omnisystem insegura/,
    );
  }

  for (const base of ["https://suporte.corzti.net.br", "http://10.0.0.5:5000", "http://192.168.10.2:5000", "http://172.20.0.4:5000", "http://[fd12::1]:5000", ambiente.OMNISYSTEM_BASE_URL]) {
    const res = await buscarClienteOmnisystem("01234567890", { OMNISYSTEM_BASE_URL: base, OMNISYSTEM_API_TOKEN: "token" }, async () => Response.json([]));
    assert.equal(res, null);
  }
});

test("consulta um cliente ativo por documento exato, confere e-mail quando disponível e rejeita correspondência ambígua", async () => {
  const cliente = { id: 12, cpf: "012.345.678-90", status: "active", email: "ti@cliente.com.br" };
  const consultar: typeof fetch = async (input, init) => {
    assert.equal(String(input), "http://127.0.0.1:5000/api/clientes?documento=01234567890");
    assert.equal(new Headers(init?.headers).get("X-Api-Token"), "token-de-teste");
    return Response.json([cliente]);
  };
  assert.equal(await buscarClienteOmnisystem("01234567890", ambiente, consultar), 12);
  assert.deepEqual(await consultarClienteOmnisystem("01234567890", "TI@cliente.com.br", ambiente, consultar), { id: 12, emailVerificado: true });
  assert.deepEqual(await consultarClienteOmnisystem("01234567890", "outro@atacante.test", ambiente, consultar), { id: 12, emailVerificado: false });
  assert.deepEqual(
    await consultarClienteOmnisystem("01234567890", "a@b.test", ambiente, async () => Response.json([{ id: 12, cpf: "012.345.678-90", status: "active" }])),
    { id: 12, emailVerificado: null },
  );
  for (const dados of [[], [cliente, { ...cliente, id: 13 }], [{ ...cliente, status: "inactive" }]]) {
    assert.equal(await buscarClienteOmnisystem("01234567890", ambiente, async () => Response.json(dados)), null);
  }
  await assert.rejects(buscarClienteOmnisystem("", ambiente, async () => assert.fail("consulta sem documento")));
});

test("mapeia urgência pela criticidade, marca título não verificado e exige confirmação de ID e cliente", async () => {
  assert.equal(urgenciaOmnisystem("parada-total"), "Alta");
  assert.equal(urgenciaOmnisystem("degradado"), "Média");
  assert.equal(urgenciaOmnisystem("duvida"), "Baixa");

  const titulo = "Segurança, firewall ou incidente";
  const descricao = "Não há conexão na unidade.";
  const abrir: typeof fetch = async (input, init) => {
    assert.equal(String(input), "http://127.0.0.1:5000/api/chamados");
    assert.equal(init?.method, "POST");
    assert.equal(new Headers(init?.headers).get("Content-Type"), "application/json; charset=utf-8");
    assert.deepEqual(JSON.parse(String(init?.body)), {
      titulo: `[Site — não verificado] ${titulo}`,
      descricao,
      cliente_id: 12,
      origem: "API",
      tipo: "Incidente",
      urgencia: "Média",
    });
    return Response.json({ id: 42, cliente_id: 12 }, { status: 201 });
  };
  const entrada = { titulo, descricao, clienteId: 12, urgencia: "Média" as const, verificado: false };
  assert.deepEqual(await criarChamadoOmnisystem(entrada, ambiente, abrir), { estado: "enviado", id: 42 });
  assert.deepEqual(await criarChamadoOmnisystem(entrada, ambiente, async () => Response.json({ id: 42, cliente_id: 99 })), { estado: "incerto" });
  assert.deepEqual(await criarChamadoOmnisystem(entrada, ambiente, async () => Response.json({}, { status: 403 })), { estado: "falhou", codigo: 403 });
  assert.deepEqual(await criarChamadoOmnisystem(entrada, ambiente, async () => { throw new Error("timeout"); }), { estado: "incerto" });
});
