export const TIPOS_MATERIAIS = ["Guia", "Guia com planilha", "Checklist", "Planilha", "E-book", "Apresentação"] as const;

export const STATUS_MATERIAIS = {
  RASCUNHO: "Rascunho",
  PUBLICADO: "Publicado",
  ARQUIVADO: "Arquivado",
} as const;

export type Material = {
  id: string;
  slug: string;
  titulo: string;
  descricao: string;
  formato: string;
  capa: string;
  telefoneObrigatorio: boolean;
  status: "PUBLICADO";
};

export const MATERIAL_SEMENTE = {
  id: "6d511ec7-96ca-453d-ba21-5d38245cbb28",
  artigoSlug: "quanto-custa-uma-hora-de-operacao-parada",
  slug: "custo-da-hora-parada",
  titulo: "O custo da hora parada por unidade",
  descricao: "O passo a passo da conta e uma planilha para preencher loja por loja, filial por filial.",
  tipo: "Guia com planilha",
  paginas: 4,
  arquivo: "corz-custo-da-hora-parada.pdf",
  capa: "capa-custo-da-hora-parada.jpg",
} as const;
