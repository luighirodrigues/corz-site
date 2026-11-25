/**
 * Materiais para download liberados por formulário.
 *
 * Enquanto o painel não gerencia materiais, o cadastro fica aqui. Cada
 * download vira um lead com origem MATERIAL e o título do material no
 * campo "interesse", pela mesma rota dos outros formulários.
 */

export type Material = {
  slug: string;
  titulo: string;
  descricao: string;
  formato: string;
  arquivo: string;
  nomeArquivo: string;
  capa: string;
};

export const materiais: Material[] = [
  {
    slug: "custo-da-hora-parada",
    titulo: "O custo da hora parada por unidade",
    descricao:
      "O passo a passo da conta deste artigo e uma planilha para preencher loja por loja, filial por filial.",
    formato: "Guia com planilha · PDF · 4 páginas",
    arquivo: "/materiais/corz-custo-da-hora-parada.pdf",
    nomeArquivo: "corz-custo-da-hora-parada.pdf",
    capa: "/materiais/capa-custo-da-hora-parada.jpg",
  },
];

/** Qual material aparece em cada artigo, pelo slug do artigo. */
const POR_ARTIGO: Record<string, string> = {
  "quanto-custa-uma-hora-de-operacao-parada": "custo-da-hora-parada",
};

export function materialDoArtigo(slugArtigo: string): Material | null {
  const slug = POR_ARTIGO[slugArtigo];
  return materiais.find((m) => m.slug === slug) ?? null;
}

/**
 * Marcador opcional no HTML do artigo. Onde ele estiver, o bloco do
 * material entra no meio do texto; sem ele, o bloco vai para o fim.
 */
export const MARCADOR_MATERIAL = "<!-- material -->";
