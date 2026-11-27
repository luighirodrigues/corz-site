import "server-only";
import { and, eq, gt } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";
import { db, esquema } from "@/db";
import { digerir, tokenAleatorio } from "@/lib/cifra";
import { origensPublicas } from "@/lib/dominios";
import { enviarAviso } from "@/lib/email";
import {
  bloquearChaves, ErroAcesso, gerarHashSenha, limiteDeAcesso, papelLegado,
  registrarAuditoria, registrarTentativa, revogarSessoes, type Transacao,
} from "./dados-acesso";
import { temPermissao, type Cargo } from "./permissoes";

const usuarios = esquema.usuarios;
const tokens = esquema.tokensAcesso;
type Tipo = (typeof tokens.$inferSelect)["tipo"];
type Autor = { usuarioId: string; ip: string };

export const senhaNova = z.string().min(12).max(200);
export const tokenAcesso = z.string().regex(/^[\w-]{43}$/);

async function emitirToken(transacao: Transacao, usuarioId: string, tipo: Tipo) {
  const token = tokenAleatorio(32);
  const duracao = tipo === "convite" ? 48 * 60 : 30;
  const expiraEm = new Date(Date.now() + duracao * 60_000);
  const tokenHash = digerir(token);
  await transacao.insert(tokens).values({ usuarioId, tipo, tokenHash, expiraEm })
    .onConflictDoUpdate({
      target: [tokens.usuarioId, tokens.tipo],
      set: { tokenHash, expiraEm, criadoEm: new Date() },
    });
  return token;
}

async function enviarLink(email: string, tipo: Tipo, token: string) {
  const convite = tipo === "convite";
  const origens = origensPublicas();
  const url = new URL(convite ? "/admin/convite" : "/admin/recuperar?modo=redefinir", (origens.painel ?? origens.site).origin);
  url.hash = new URLSearchParams({ token }).toString();
  const titulo = convite ? "Convite para o painel CORZ" : "Redefinição de senha do painel CORZ";
  return enviarAviso({
    assunto: titulo, titulo, para: email,
    resumo: convite
      ? "Você recebeu um convite para o painel CORZ. Use o link abaixo para definir sua senha em até 48 horas e depois configure a autenticação em duas etapas."
      : "Foi solicitada uma redefinição da senha da sua conta. Use o link em até 30 minutos. Se você não fez a solicitação, ignore este e-mail.",
    campos: [{
      rotulo: convite ? "Link do convite" : "Link de redefinição",
      valor: convite ? "Aceitar convite" : "Redefinir senha",
      href: url.toString(),
    }],
  });
}

export async function convidarConta(dados: { nome: string; email: string; cargo: Cargo }, autor: Autor) {
  const { nome, email, cargo } = dados;
  const token = await db.transaction(async (transacao) => {
    await bloquearChaves(transacao, ["admin:gerir-contas"]);
    const [ator] = await transacao.select().from(usuarios).where(eq(usuarios.id, autor.usuarioId));
    if (!ator?.ativo || !temPermissao(ator.cargoPainel, "usuarios:gerenciar")) {
      throw new ErroAcesso("Sem permissão.", 403);
    }
    const [existente] = await transacao.select().from(usuarios).where(eq(usuarios.email, email)).for("update");
    if (existente && (existente.ativo || !existente.convidadoEm || existente.conviteAceitoEm)) {
      throw new ErroAcesso("Já existe uma conta com esse e-mail.", 409);
    }

    const campos = { nome, cargoPainel: cargo, papel: papelLegado(cargo), convidadoEm: new Date() };
    let usuarioId = existente?.id;
    if (usuarioId) {
      await transacao.update(usuarios).set({ ...campos, atualizadoEm: new Date() }).where(eq(usuarios.id, usuarioId));
    } else {
      const [criado] = await transacao.insert(usuarios).values({
        ...campos, email, senhaHash: "", ativo: false,
      }).returning({ id: usuarios.id });
      usuarioId = criado!.id;
    }
    const token = await emitirToken(transacao, usuarioId, "convite");
    await registrarAuditoria({ ...autor, acao: "emitir_convite", entidade: "usuario", entidadeId: usuarioId, detalhe: { cargo } }, transacao);
    return token;
  });

  const enviado = await enviarLink(email, "convite", token);
  if (!enviado) throw new ErroAcesso("Não foi possível enviar o e-mail do convite. Envie novamente após verificar o SMTP.", 502);
}

export async function solicitarRecuperacao(email: string, ip: string) {
  const resultado = await db.transaction(async (transacao) => {
    if ((await limiteDeAcesso(transacao, "recuperacao", email, ip)).bloqueado) return { bloqueado: true } as const;
    const [usuario] = await transacao.select().from(usuarios).where(eq(usuarios.email, email)).for("update");
    // Solicitações aceitas entram na janela, inclusive para endereços inexistentes.
    await registrarTentativa(transacao, "recuperacao", email, ip);
    if (!usuario?.ativo) return { bloqueado: false } as const;
    const token = await emitirToken(transacao, usuario.id, "recuperacao");
    await registrarAuditoria({ usuarioId: usuario.id, acao: "solicitar_recuperacao", entidade: "usuario", entidadeId: usuario.id, ip }, transacao);
    return { bloqueado: false, token } as const;
  });

  if (resultado.bloqueado) return false;
  const { token } = resultado;
  if (token) after(async () => { await enviarLink(email, "recuperacao", token); });
  return true;
}

export async function resgatarToken(tipo: Tipo, token: string, senha: string, ip: string) {
  const tokenHash = digerir(token);
  const chaveTentativa = `resgate:${tokenHash}`;

  return db.transaction(async (transacao) => {
    if ((await limiteDeAcesso(transacao, "resgatar", chaveTentativa, ip)).bloqueado) return "bloqueado";
    const agora = new Date();
    const filtro = and(eq(tokens.tokenHash, tokenHash), eq(tokens.tipo, tipo), gt(tokens.expiraEm, agora));
    const [candidato] = await transacao.select({ usuarioId: tokens.usuarioId }).from(tokens).where(filtro);
    if (!candidato) {
      await registrarTentativa(transacao, "resgatar", chaveTentativa, ip);
      return "invalido";
    }

    const [usuario] = await transacao.select().from(usuarios).where(eq(usuarios.id, candidato.usuarioId)).for("update");
    const podeResgatar = tipo === "convite"
      ? usuario?.convidadoEm && !usuario.conviteAceitoEm && !usuario.ativo
      : usuario?.ativo;
    if (!podeResgatar) return "invalido";

    const [consumido] = await transacao.delete(tokens).where(and(filtro, gt(tokens.expiraEm, new Date()))).returning({ id: tokens.id });
    if (!consumido) return "invalido";
    await transacao.update(usuarios).set({
      senhaHash: await gerarHashSenha(senha),
      senhaAlteradaEm: agora,
      atualizadoEm: agora,
      ...(tipo === "convite" ? { ativo: true, conviteAceitoEm: agora } : {}),
    }).where(eq(usuarios.id, usuario.id));
    await revogarSessoes(usuario.id, transacao);
    await registrarTentativa(transacao, "resgatar", chaveTentativa, ip, true);
    await registrarAuditoria({
      usuarioId: usuario.id, acao: tipo === "convite" ? "aceitar_convite" : "redefinir_senha",
      entidade: "usuario", entidadeId: usuario.id, ip,
    }, transacao);
    return "ok";
  });
}
