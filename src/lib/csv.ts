export function csvSeguro(linhas: readonly (readonly unknown[])[]) {
  const linhasCsv = linhas.map((linha) => linha.map((valor) => {
    const texto = valor instanceof Date ? valor.toISOString() : String(valor ?? "");
    const seguro = /^(?:\s*[=+@-]|[\t\r\n])/.test(texto) ? `'${texto}` : texto;
    return `"${seguro.replaceAll('"', '""')}"`;
  }).join(","));
  return `\uFEFF${linhasCsv.join("\r\n")}\r\n`;
}
