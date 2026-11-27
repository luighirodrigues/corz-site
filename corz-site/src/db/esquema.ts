/**
 * CORZ — esquema de dados (Drizzle + Postgres)
 *
 * Blog editorial com agendamento, painel administrativo com sessões
 * server-side revogáveis, captação de leads e trilha de auditoria.
 */

import {
  pgTable,
  pgEnum,
  text,
  varchar,
  boolean,
  integer,
  timestamp,
  jsonb,
  primaryKey,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { CARGOS } from "../lib/admin/permissoes";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

// ---------- Enums --------------------------------------------

export const papelEnum = pgEnum("papel", ["ADMIN", "EDITOR", "AUTOR"]);
export const cargoPainelEnum = pgEnum("cargo_painel", CARGOS);
export const tipoTokenAcessoEnum = pgEnum("tipo_token_acesso", ["convite", "recuperacao"]);
export const statusArtigoEnum = pgEnum("status_artigo", [
  "RASCUNHO",
  "EM_REVISAO",
  "AGENDADO",
  "PUBLICADO",
  "ARQUIVADO",
]);
export const origemLeadEnum = pgEnum("origem_lead", [
  "CONTATO",
  "DIAGNOSTICO",
  "SUPORTE",
  "MATERIAL",
  "CHECKLIST",
  "NEWSLETTER",
]);

// ---------- Acesso -------------------------------------------

export const usuarios = pgTable(
  "usuarios",
  {
    id: id(),
    nome: varchar("nome", { length: 120 }).notNull(),
    email: varchar("email", { length: 180 }).notNull(),
    senhaHash: text("senha_hash").notNull(),
    papel: papelEnum("papel").notNull().default("AUTOR"),
    cargoPainel: cargoPainelEnum("cargo_painel").notNull().default("suporte"),
    ativo: boolean("ativo").notNull().default(true),
    conviteAceitoEm: timestamp("convite_aceito_em", { withTimezone: true }),
    convidadoEm: timestamp("convidado_em", { withTimezone: true }),
    avatarUrl: text("avatar_url"),
    cargo: varchar("cargo", { length: 120 }),
    bio: text("bio"),
    /** Segredo TOTP cifrado em repouso (AES-256-GCM). */
    segredo2fa: text("segredo_2fa"),
    doisFatores: boolean("dois_fatores").notNull().default(false),
    totpUltimoPasso: integer("totp_ultimo_passo"),
    /** Hashes dos códigos de recuperação — nunca em texto claro. */
    codigosBackup: text("codigos_backup")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    senhaAlteradaEm: timestamp("senha_alterada_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
    ultimoAcesso: timestamp("ultimo_acesso", { withTimezone: true }),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
    atualizadoEm: timestamp("atualizado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("usuarios_email_idx").on(t.email)]
);

export const sessoes = pgTable(
  "sessoes",
  {
    id: id(),
    /** Apenas o hash SHA-256 do token: vazamento do banco não concede acesso. */
    tokenHash: text("token_hash").notNull(),
    csrfHash: text("csrf_hash"),
    confirmadaEm: timestamp("confirmada_em", { withTimezone: true }),
    segredoPendente: text("segredo_pendente"),
    usuarioId: text("usuario_id")
      .notNull()
      .references(() => usuarios.id, { onDelete: "cascade" }),
    expiraEm: timestamp("expira_em", { withTimezone: true }).notNull(),
    /** Renovação deslizante: a sessão morre se ficar ociosa. */
    ultimoUso: timestamp("ultimo_uso", { withTimezone: true })
      .notNull()
      .defaultNow(),
    ip: varchar("ip", { length: 64 }),
    agente: text("agente"),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("sessoes_token_idx").on(t.tokenHash),
    index("sessoes_usuario_idx").on(t.usuarioId),
    index("sessoes_expira_idx").on(t.expiraEm),
  ]
);

export const tentativasLogin = pgTable(
  "tentativas_login",
  {
    id: id(),
    email: varchar("email", { length: 180 }).notNull(),
    ip: varchar("ip", { length: 64 }).notNull(),
    sucesso: boolean("sucesso").notNull().default(false),
    tipo: varchar("tipo", { length: 24 }).notNull().default("login"),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("tentativas_email_idx").on(t.email, t.criadoEm),
    index("tentativas_ip_idx").on(t.ip, t.criadoEm),
  ]
);

export const tokensAcesso = pgTable(
  "tokens_acesso",
  {
    id: id(),
    usuarioId: text("usuario_id")
      .notNull()
      .references(() => usuarios.id, { onDelete: "cascade" }),
    tipo: tipoTokenAcessoEnum("tipo").notNull(),
    tokenHash: text("token_hash").notNull(),
    expiraEm: timestamp("expira_em", { withTimezone: true }).notNull(),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("tokens_acesso_token_idx").on(t.tokenHash),
    uniqueIndex("tokens_acesso_usuario_tipo_idx").on(t.usuarioId, t.tipo),
  ]
);

export const politicaAdmin = pgTable("politica_admin", {
  id: text("id").primaryKey(),
  ocioMinutos: integer("ocio_minutos").notNull().default(480),
  tentativasPorEmail: integer("tentativas_por_email").notNull().default(5),
  retencaoCurriculosMeses: integer("retencao_curriculos_meses").notNull().default(12),
  retencaoLeadsMeses: integer("retencao_leads_meses").notNull().default(24),
});

export const estadoNotificacaoEnum = pgEnum("estado_notificacao", [
  "pendente", "processando", "enviado", "falhou",
]);

export const notificacoes = pgTable("notificacoes", {
  chave: text("chave").primaryKey(),
  aviso: jsonb("aviso").notNull(),
  estado: estadoNotificacaoEnum("estado").notNull().default("pendente"),
  tentativas: integer("tentativas").notNull().default(0),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  reserva: text("reserva"),
  reservaExpiraEm: timestamp("reserva_expira_em", { withTimezone: true }),
  ultimaTentativaEm: timestamp("ultima_tentativa_em", { withTimezone: true }),
  enviadoEm: timestamp("enviado_em", { withTimezone: true }),
}, (t) => [index("notificacoes_pendentes_idx").on(t.estado, t.criadoEm)]);

export const estadoCandidaturaEnum = pgEnum("estado_candidatura", [
  "pendente", "confirmada", "arquivada", "excluindo",
]);

export const candidaturas = pgTable("candidaturas", {
  id: id(),
  chaveEnvio: varchar("chave_envio", { length: 36 }).notNull(),
  resumoEnvio: varchar("resumo_envio", { length: 64 }).notNull(),
  nome: varchar("nome", { length: 160 }).notNull(),
  email: varchar("email", { length: 180 }).notNull(),
  telefone: varchar("telefone", { length: 40 }),
  area: varchar("area", { length: 100 }).notNull(),
  linkedin: text("linkedin"),
  instagram: text("instagram"),
  mensagem: text("mensagem"),
  estado: estadoCandidaturaEnum("estado").notNull().default("pendente"),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  confirmadoEm: timestamp("confirmado_em", { withTimezone: true }),
  arquivadoEm: timestamp("arquivado_em", { withTimezone: true }),
}, (t) => [
  uniqueIndex("candidaturas_chave_idx").on(t.chaveEnvio),
  index("candidaturas_fila_idx").on(t.estado, t.criadoEm),
  index("candidaturas_area_idx").on(t.area),
]);

export const curriculosArquivos = pgTable("curriculos_arquivos", {
  candidaturaId: text("candidatura_id").primaryKey().references(() => candidaturas.id, { onDelete: "cascade" }),
  referenciaSftp: text("referencia_sftp").notNull(),
  extensao: varchar("extensao", { length: 4 }).notNull(),
  tipo: varchar("tipo", { length: 100 }).notNull(),
  tamanho: integer("tamanho").notNull(),
  sha256: varchar("sha256", { length: 64 }).notNull(),
}, (t) => [uniqueIndex("curriculos_referencia_idx").on(t.referenciaSftp)]);

export const logsAuditoria = pgTable(
  "logs_auditoria",
  {
    id: id(),
    usuarioId: text("usuario_id").references(() => usuarios.id, {
      onDelete: "set null",
    }),
    acao: varchar("acao", { length: 80 }).notNull(),
    entidade: varchar("entidade", { length: 60 }).notNull(),
    entidadeId: text("entidade_id"),
    detalhe: jsonb("detalhe"),
    ip: varchar("ip", { length: 64 }),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("auditoria_data_idx").on(t.criadoEm),
    index("auditoria_entidade_idx").on(t.entidade, t.entidadeId),
  ]
);

// ---------- Conteúdo -----------------------------------------

export const categorias = pgTable(
  "categorias",
  {
    id: id(),
    slug: varchar("slug", { length: 120 }).notNull(),
    nome: varchar("nome", { length: 120 }).notNull(),
    descricao: text("descricao"),
    cor: varchar("cor", { length: 9 }).notNull().default("#6993E3"),
    ordem: integer("ordem").notNull().default(0),
    seoTitulo: varchar("seo_titulo", { length: 180 }),
    seoDescricao: text("seo_descricao"),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("categorias_slug_idx").on(t.slug)]
);

export const tags = pgTable(
  "tags",
  {
    id: id(),
    slug: varchar("slug", { length: 120 }).notNull(),
    nome: varchar("nome", { length: 120 }).notNull(),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("tags_slug_idx").on(t.slug)]
);

export const artigos = pgTable(
  "artigos",
  {
    id: id(),
    slug: varchar("slug", { length: 200 }).notNull(),
    titulo: varchar("titulo", { length: 200 }).notNull(),
    subtitulo: text("subtitulo"),
    resumo: text("resumo").notNull(),
    /** HTML já sanitizado no servidor antes de gravar. */
    conteudo: text("conteudo").notNull(),
    /** Texto puro: busca interna e leitura por agentes. */
    textoPuro: text("texto_puro").notNull().default(""),
    status: statusArtigoEnum("status").notNull().default("RASCUNHO"),
    materialId: text("material_id").references(() => materiais.id, { onDelete: "set null" }),

    capaUrl: text("capa_url"),
    capaAlt: varchar("capa_alt", { length: 240 }),

    publicadoEm: timestamp("publicado_em", { withTimezone: true }),
    agendadoPara: timestamp("agendado_para", { withTimezone: true }),
    revisadoEm: timestamp("revisado_em", { withTimezone: true }),

    destaque: boolean("destaque").notNull().default(false),
    tempoLeitura: integer("tempo_leitura").notNull().default(1),
    visualizacoes: integer("visualizacoes").notNull().default(0),

    // SEO / GEO
    seoTitulo: varchar("seo_titulo", { length: 180 }),
    seoDescricao: text("seo_descricao"),
    seoImagem: text("seo_imagem"),
    canonical: text("canonical"),
    noindex: boolean("noindex").notNull().default(false),
    /** [{pergunta, resposta}] → FAQPage no JSON-LD. */
    faq: jsonb("faq").$type<{ pergunta: string; resposta: string }[]>(),
    /** 40-60 palavras. O trecho que um LLM cita. */
    respostaCurta: text("resposta_curta"),

    autorId: text("autor_id")
      .notNull()
      .references(() => usuarios.id),
    categoriaId: text("categoria_id").references(() => categorias.id, {
      onDelete: "set null",
    }),

    criadoEm: timestamp("criado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
    atualizadoEm: timestamp("atualizado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("artigos_slug_idx").on(t.slug),
    index("artigos_publicacao_idx").on(t.status, t.publicadoEm),
    index("artigos_agenda_idx").on(t.status, t.agendadoPara),
    index("artigos_categoria_idx").on(t.categoriaId),
  ]
);

export const artigosTags = pgTable(
  "artigos_tags",
  {
    artigoId: text("artigo_id")
      .notNull()
      .references(() => artigos.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.artigoId, t.tagId] })]
);

export const visibilidadeMidiaEnum = pgEnum("visibilidade_midia", ["privada", "publica"]);

export const midias = pgTable(
  "midias",
  {
    id: id(),
    chave: text("chave").notNull(),
    url: text("url").notNull(),
    nome: varchar("nome", { length: 240 }).notNull(),
    mime: varchar("mime", { length: 80 }).notNull(),
    tamanho: integer("tamanho").notNull(),
    visibilidade: visibilidadeMidiaEnum("visibilidade").notNull().default("privada"),
    largura: integer("largura"),
    altura: integer("altura"),
    alt: varchar("alt", { length: 240 }),
    enviadoPor: text("enviado_por").references(() => usuarios.id, {
      onDelete: "set null",
    }),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("midias_chave_idx").on(t.chave)]
);

export const statusMaterialEnum = pgEnum("status_material", ["RASCUNHO", "PUBLICADO", "ARQUIVADO"]);

export const materiais = pgTable("materiais", {
  id: id(),
  slug: varchar("slug", { length: 160 }).notNull(),
  titulo: varchar("titulo", { length: 120 }).notNull(),
  descricao: text("descricao").notNull(),
  tipo: varchar("tipo", { length: 40 }).notNull(),
  paginas: integer("paginas").notNull(),
  status: statusMaterialEnum("status").notNull().default("RASCUNHO"),
  arquivoId: text("arquivo_id").references(() => midias.id),
  capaId: text("capa_id").references(() => midias.id),
  telefoneObrigatorio: boolean("telefone_obrigatorio").notNull().default(false),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("materiais_slug_idx").on(t.slug),
  index("materiais_status_idx").on(t.status, t.atualizadoEm),
]);

// ---------- Captação e operação -------------------------------

export const leads = pgTable(
  "leads",
  {
    id: id(),
    nome: varchar("nome", { length: 160 }).notNull(),
    email: varchar("email", { length: 180 }).notNull(),
    telefone: varchar("telefone", { length: 40 }),
    empresa: varchar("empresa", { length: 160 }),
    cargo: varchar("cargo", { length: 120 }),
    interesse: varchar("interesse", { length: 120 }),
    mensagem: text("mensagem"),
    origem: origemLeadEnum("origem").notNull().default("CONTATO"),
    pagina: text("pagina"),
    utm: jsonb("utm"),
    materialSlug: varchar("material_slug", { length: 160 }),
    unidades: varchar("unidades", { length: 30 }),
    aceiteEm: timestamp("aceite_em", { withTimezone: true }),
    chaveEnvio: varchar("chave_envio", { length: 36 }),
    resumoEnvio: varchar("resumo_envio", { length: 64 }),
    ip: varchar("ip", { length: 64 }),
    lido: boolean("lido").notNull().default(false),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("leads_data_idx").on(t.criadoEm),
    index("leads_email_origem_data_idx").on(t.email, t.origem, t.criadoEm),
    uniqueIndex("leads_chave_envio_idx").on(t.chaveEnvio),
  ]
);

export const resgatesMateriais = pgTable("resgates_materiais", {
  leadId: text("lead_id").primaryKey().references(() => leads.id, { onDelete: "cascade" }),
  materialId: text("material_id").notNull().references(() => materiais.id, { onDelete: "cascade" }),
  arquivoId: text("arquivo_id").notNull().references(() => midias.id),
  expiraEm: timestamp("expira_em", { withTimezone: true }).notNull(),
}, (t) => [index("resgates_materiais_material_idx").on(t.materialId)]);

export const assinantes = pgTable(
  "assinantes",
  {
    id: id(),
    email: varchar("email", { length: 180 }).notNull(),
    nome: varchar("nome", { length: 160 }),
    confirmado: boolean("confirmado").notNull().default(false),
    tokenConfirmacao: text("token_confirmacao"),
    tokenDescadastro: text("token_descadastro").notNull(),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
    confirmadoEm: timestamp("confirmado_em", { withTimezone: true }),
  },
  (t) => [uniqueIndex("assinantes_email_idx").on(t.email)]
);

export const redirecionamentos = pgTable(
  "redirecionamentos",
  {
    id: id(),
    de: text("de").notNull(),
    para: text("para").notNull(),
    tipo: integer("tipo").notNull().default(301),
    ativo: boolean("ativo").notNull().default(true),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("redirecionamentos_de_idx").on(t.de)]
);

export const configuracoes = pgTable("configuracoes", {
  chave: varchar("chave", { length: 120 }).primaryKey(),
  valor: jsonb("valor").notNull(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const salesforceTentativas = pgTable("salesforce_tentativas", {
  id: id(),
  leadId: text("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  usuarioId: text("usuario_id").references(() => usuarios.id, { onDelete: "set null" }),
  sucesso: boolean("sucesso").notNull(),
  idRemoto: varchar("id_remoto", { length: 18 }),
  erro: varchar("erro", { length: 180 }),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("salesforce_tentativas_lead_idx").on(t.leadId, t.criadoEm)]);

// ---------- Relações -----------------------------------------

export const relUsuarios = relations(usuarios, ({ many }) => ({
  sessoes: many(sessoes),
  artigos: many(artigos),
  midias: many(midias),
}));

export const relSessoes = relations(sessoes, ({ one }) => ({
  usuario: one(usuarios, {
    fields: [sessoes.usuarioId],
    references: [usuarios.id],
  }),
}));

export const relArtigos = relations(artigos, ({ one, many }) => ({
  autor: one(usuarios, {
    fields: [artigos.autorId],
    references: [usuarios.id],
  }),
  categoria: one(categorias, {
    fields: [artigos.categoriaId],
    references: [categorias.id],
  }),
  tags: many(artigosTags),
}));

export const relCategorias = relations(categorias, ({ many }) => ({
  artigos: many(artigos),
}));

export const relTags = relations(tags, ({ many }) => ({
  artigos: many(artigosTags),
}));

export const relArtigosTags = relations(artigosTags, ({ one }) => ({
  artigo: one(artigos, {
    fields: [artigosTags.artigoId],
    references: [artigos.id],
  }),
  tag: one(tags, { fields: [artigosTags.tagId], references: [tags.id] }),
}));

export type Artigo = typeof artigos.$inferSelect;
export type NovoArtigo = typeof artigos.$inferInsert;
export type Usuario = typeof usuarios.$inferSelect;
export type Categoria = typeof categorias.$inferSelect;

export const statusChamadoEnum = pgEnum("status_chamado", [
  "novo", "em_atendimento", "aguardando_cliente", "resolvido", "fechado",
]);

export const tipoEventoChamadoEnum = pgEnum("tipo_evento_chamado", [
  "abertura", "atualizacao", "resposta",
]);

export const estadoOmnisystemEnum = pgEnum("estado_omnisystem", [
  "triagem", "pendente", "enviando", "enviado", "falhou", "incerto", "descartado",
]);

export const chamados = pgTable("chamados", {
  id: id(),
  protocolo: varchar("protocolo", { length: 9 }).notNull(),
  chaveAbertura: varchar("chave_abertura", { length: 36 }),
  nome: varchar("nome", { length: 160 }).notNull(),
  email: varchar("email", { length: 180 }).notNull(),
  telefone: varchar("telefone", { length: 40 }).notNull(),
  empresa: varchar("empresa", { length: 160 }).notNull(),
  unidade: varchar("unidade", { length: 160 }),
  criticidade: varchar("criticidade", { length: 20 }).notNull(),
  categoria: varchar("categoria", { length: 32 }).notNull(),
  descricao: text("descricao").notNull(),
  omnisystemClienteId: integer("omnisystem_cliente_id"),
  omnisystemId: integer("omnisystem_id"),
  omnisystemEstado: estadoOmnisystemEnum("omnisystem_estado"),
  omnisystemDocumento: varchar("omnisystem_documento", { length: 64 }),
  omnisystemEmailVerificado: boolean("omnisystem_email_verificado"),
  omnisystemInicio: timestamp("omnisystem_inicio", { withTimezone: true }),
  omnisystemErroHttp: integer("omnisystem_erro_http"),
  ip: varchar("ip", { length: 64 }),
  status: statusChamadoEnum("status").notNull().default("novo"),
  responsavelId: text("responsavel_id").references(() => usuarios.id, { onDelete: "set null" }),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("chamados_protocolo_idx").on(t.protocolo),
  uniqueIndex("chamados_chave_abertura_idx").on(t.chaveAbertura),
  index("chamados_status_data_idx").on(t.status, t.criadoEm),
  index("chamados_responsavel_idx").on(t.responsavelId),
  index("chamados_omnisystem_fila_idx").on(t.omnisystemEstado, t.criadoEm),
  index("chamados_ip_data_idx").on(t.ip, t.criadoEm),
  index("chamados_email_data_idx").on(t.email, t.criadoEm),
]);

export const chamadoEventos = pgTable("chamado_eventos", {
  id: id(),
  sequencia: integer("sequencia").notNull().generatedAlwaysAsIdentity(),
  chamadoId: text("chamado_id").notNull().references(() => chamados.id, { onDelete: "cascade" }),
  tipo: tipoEventoChamadoEnum("tipo").notNull(),
  autorId: text("autor_id").references(() => usuarios.id, { onDelete: "set null" }),
  autorNome: varchar("autor_nome", { length: 120 }),
  mensagem: text("mensagem"),
  statusAnterior: statusChamadoEnum("status_anterior"),
  statusNovo: statusChamadoEnum("status_novo"),
  responsavelAnterior: varchar("responsavel_anterior", { length: 120 }),
  responsavelNovo: varchar("responsavel_novo", { length: 120 }),
  notificacaoChave: varchar("notificacao_chave", { length: 180 }).references(() => notificacoes.chave, { onDelete: "set null" }),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("chamado_eventos_ordem_idx").on(t.chamadoId, t.sequencia)]);
