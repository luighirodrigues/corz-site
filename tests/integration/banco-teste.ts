const ERRO =
  "Defina CORZ_TESTE_DATABASE_URL para um PostgreSQL de loopback com banco e usuário terminados em _teste.";
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const NOME_TESTE = /^[a-z][a-z0-9_]*_teste$/;

export function validarBancoDeTeste(valor: string | undefined): string {
  if (!valor) throw new Error(ERRO);
  let url: URL;
  try {
    url = new URL(valor);
  } catch {
    throw new Error(ERRO);
  }
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !LOOPBACK.has(url.hostname) ||
    !NOME_TESTE.test(url.username) ||
    !NOME_TESTE.test(url.pathname.slice(1)) ||
    url.search ||
    url.hash
  ) {
    throw new Error(ERRO);
  }
  return valor;
}
