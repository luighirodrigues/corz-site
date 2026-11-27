export const CARGOS = Object.freeze([
  "suporte",
  "comercial",
  "conteudo",
  "agencia",
  "gerente",
  "admin",
] as const);

export type Cargo = (typeof CARGOS)[number];

export const CARGO_NOMES = Object.freeze({
  suporte: "Suporte",
  comercial: "Comercial",
  conteudo: "Conteúdo",
  agencia: "Agência",
  gerente: "Gerente",
  admin: "Administrador",
} satisfies Record<Cargo, string>);

export const PERMISSOES = Object.freeze({
  "chamados:ver": "Ver chamados de suporte",
  "chamados:responder": "Responder e mudar status de chamado",
  "leads:ver": "Ver leads",
  "leads:exportar": "Exportar leads em CSV",
  "leads:salesforce": "Enviar lead ao Salesforce",
  "blog:editar": "Ver e escrever artigos",
  "blog:publicar": "Publicar artigos",
  "materiais:gerenciar": "Gerenciar materiais para download",
  "curriculos:ver": "Ver banco de currículos",
  "cartoes:gerenciar": "Gerenciar cartões digitais",
  "usuarios:gerenciar": "Gerenciar usuários e cargos",
  "integracoes:gerenciar": "Gerenciar integrações",
  "seguranca:gerenciar": "Gerenciar segurança e auditoria",
  "bio:editar": "Editar a bio",
});

export type Permissao = keyof typeof PERMISSOES;

const CARGOS_POR_PERMISSAO: Record<Permissao, readonly Cargo[]> = {
  "chamados:ver": ["suporte", "gerente", "admin"],
  "chamados:responder": ["suporte", "gerente", "admin"],
  "leads:ver": ["comercial", "agencia", "gerente", "admin"],
  "leads:exportar": ["comercial", "gerente", "admin"],
  "leads:salesforce": ["comercial", "gerente", "admin"],
  "blog:editar": ["conteudo", "agencia", "gerente", "admin"],
  "blog:publicar": ["conteudo", "agencia", "gerente", "admin"],
  "materiais:gerenciar": ["conteudo", "gerente", "admin"],
  "curriculos:ver": ["gerente", "admin"],
  "cartoes:gerenciar": ["gerente", "admin"],
  "usuarios:gerenciar": ["admin"],
  "integracoes:gerenciar": ["admin"],
  "seguranca:gerenciar": ["admin"],
  "bio:editar": ["conteudo", "gerente", "admin"],
};

export function ehCargo(valor: unknown): valor is Cargo {
  return typeof valor === "string" && Object.hasOwn(CARGO_NOMES, valor);
}

export function temPermissao(cargo: unknown, permissao: unknown): boolean {
  return (
    ehCargo(cargo) &&
    typeof permissao === "string" &&
    Object.hasOwn(CARGOS_POR_PERMISSAO, permissao) &&
    CARGOS_POR_PERMISSAO[permissao as Permissao].includes(cargo)
  );
}
