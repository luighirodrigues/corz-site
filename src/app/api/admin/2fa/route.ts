import { randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { generateSecret, generateURI, verify as verificarOtp } from "otplib";
import QRCode from "qrcode";
import { z } from "zod";
import { db, esquema } from "@/db";
import { respostaJson } from "@/lib/requisicao";
import { conferirCsrf, credenciaisSessao, criarSessao, gravarCookiesSessao, sessaoPendente } from "@/lib/auth";
import { cifrar, decifrar, digerir, iguaisEmTempoConstante } from "@/lib/cifra";
import { limiteDeAcesso, registrarAuditoria, registrarTentativa, revogarSessoes } from "@/lib/admin/dados-acesso";

export const runtime = "nodejs";

const entrada = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("iniciar") }),
  z.object({ acao: z.literal("confirmar"), codigo: z.string().trim().min(1).max(32) }),
]);

export async function POST(req: Request) {
  const pendente = await sessaoPendente();
  if (!(await conferirCsrf(req))) return respostaJson({ ok: false, erro: "Token inválido." }, 403);

  const analise = entrada.safeParse(await req.json().catch(() => null));
  if (!analise.success) return respostaJson({ ok: false, erro: "Ação ou código inválido." }, 400);
  if (!pendente) return respostaJson({ ok: false, erro: "A verificação expirou. Entre novamente." }, 401);

  const dados = analise.data;
  const cliente = await credenciaisSessao();
  const resultado = await db.transaction(async (transacao) => {
    if (dados.acao === "confirmar" && (await limiteDeAcesso(transacao, "2fa", pendente.email, cliente.ip)).bloqueado) {
      return { status: 429, erro: "Muitas tentativas. Aguarde 15 minutos." } as const;
    }

    const u = esquema.usuarios;
    const s = esquema.sessoes;
    const [usuario] = await transacao.select().from(u).where(eq(u.id, pendente.usuarioId)).for("update");
    const agora = new Date();
    const [sessao] = await transacao.select().from(s).where(and(
      eq(s.id, pendente.sessaoId),
      gt(s.expiraEm, agora),
      isNull(s.confirmadaEm),
    )).for("update");
    if (!usuario?.ativo || !sessao) return { status: 401, erro: "A verificação expirou. Entre novamente." } as const;

    if (dados.acao === "iniciar") {
      if (usuario.doisFatores) return { status: 409, erro: "O segundo fator já está cadastrado." } as const;
      const segredo = sessao.segredoPendente ? decifrar(sessao.segredoPendente) : generateSecret();
      if (!sessao.segredoPendente) {
        await transacao.update(s).set({ segredoPendente: cifrar(segredo) }).where(eq(s.id, sessao.id));
      }
      return { status: 200, tipo: "configurar", segredo, email: usuario.email } as const;
    }

    const segredo = usuario.doisFatores ? usuario.segredo2fa : sessao.segredoPendente;
    if (!segredo) return { status: 409, erro: "Inicie a configuração do autenticador." } as const;
    const codigo = dados.codigo.toUpperCase();
    let passo: number | null = null;
    let indiceBackup = -1;
    if (/^\d{6}$/.test(codigo)) {
      const verificacao = await verificarOtp({
        token: codigo,
        secret: decifrar(segredo),
        epochTolerance: 30,
        afterTimeStep: usuario.totpUltimoPasso ?? undefined,
      });
      if (verificacao.valid && "timeStep" in verificacao) passo = verificacao.timeStep;
    } else if (usuario.doisFatores) {
      const alvo = digerir(codigo);
      indiceBackup = usuario.codigosBackup.findIndex((hash) => iguaisEmTempoConstante(hash, alvo));
    }

    const valido = passo !== null || indiceBackup >= 0;
    await registrarTentativa(transacao, "2fa", usuario.email, cliente.ip, valido);
    if (!valido) {
      await registrarAuditoria({
        usuarioId: usuario.id, acao: "falha_2fa", entidade: "sessao", entidadeId: sessao.id, ip: cliente.ip,
      }, transacao);
      return { status: 422, erro: "Código inválido, expirado ou já usado." } as const;
    }

    const configurando = !usuario.doisFatores;
    const codigos = configurando
      ? Array.from({ length: 8 }, () => randomBytes(8).toString("hex").toUpperCase())
      : undefined;
    await transacao.update(u).set({
      doisFatores: true,
      segredo2fa: segredo,
      totpUltimoPasso: passo ?? usuario.totpUltimoPasso,
      codigosBackup: codigos?.map(digerir) ?? usuario.codigosBackup.filter((_, i) => i !== indiceBackup),
      ultimoAcesso: agora,
      atualizadoEm: agora,
    }).where(eq(u.id, usuario.id));
    if (configurando) {
      await revogarSessoes(usuario.id, transacao);
      await registrarAuditoria({
        usuarioId: usuario.id, acao: "ativar_2fa", entidade: "usuario", entidadeId: usuario.id, ip: cliente.ip,
      }, transacao);
    }
    const confirmada = await criarSessao(transacao, usuario.id, cliente, true);
    await registrarAuditoria({
      usuarioId: usuario.id, acao: "entrar", entidade: "sessao", entidadeId: confirmada.sessaoId,
      detalhe: { codigoRecuperacao: indiceBackup >= 0 }, ip: cliente.ip,
    }, transacao);
    return { status: 200, tipo: "confirmada", confirmada, codigos } as const;
  });

  if ("erro" in resultado) return respostaJson({ ok: false, erro: resultado.erro }, resultado.status);
  if (resultado.tipo === "configurar") {
    const uri = generateURI({ issuer: "CORZ Painel", label: resultado.email, secret: resultado.segredo });
    const qr = await QRCode.toDataURL(uri, { margin: 1, width: 240 });
    return respostaJson({ ok: true, qr, segredo: resultado.segredo });
  }
  await gravarCookiesSessao(resultado.confirmada);
  return respostaJson({ ok: true, codigos: resultado.codigos });
}
