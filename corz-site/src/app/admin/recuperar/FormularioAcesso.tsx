"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { apiAdmin } from "@/lib/cliente";
import { useHidratado } from "../login/useHidratado";

const mensagens = {
  solicitar: {
    acao: "Enviar link",
    sucesso: "Se houver uma conta ativa com esse e-mail, você receberá um link para redefinir a senha.",
  },
  redefinir: {
    acao: "Salvar nova senha",
    sucesso: "Senha redefinida. Entre com a nova senha e confirme o segundo fator.",
  },
  convite: {
    acao: "Aceitar convite",
    sucesso: "Convite aceito. Entre com sua senha para configurar o segundo fator.",
  },
};

export default function FormularioAcesso({ modo }: { modo: keyof typeof mensagens }) {
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [concluido, setConcluido] = useState(false);
  const token = useRef<string | null>(null);
  const hidratado = useHidratado();
  const solicitacao = modo === "solicitar";

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErro("");
    const formulario = new FormData(evento.currentTarget);
    const senha = formulario.get("senha");
    let corpo: { email: FormDataEntryValue | null } | { token: string; senha: FormDataEntryValue | null };

    if (solicitacao) {
      corpo = { email: formulario.get("email") };
    } else {
      if (!token.current) {
        token.current = new URLSearchParams(window.location.hash.slice(1)).get("token");
        if (token.current) {
          window.history.replaceState(null, "", window.location.pathname + window.location.search);
        }
      }
      if (!token.current) {
        setErro("Abra o link que recebeu por e-mail.");
        return;
      }
      if (senha !== formulario.get("confirmacao")) {
        setErro("As senhas precisam ser iguais.");
        return;
      }
      corpo = { token: token.current, senha };
    }

    setEnviando(true);
    try {
      const rota = modo === "convite" ? "convite" : "recuperacao";
      const resposta = await apiAdmin(`/api/admin/acesso/${rota}`, { corpo });
      if (!resposta.ok) {
        setErro(String(resposta.dados.erro ?? "Não foi possível concluir. Tente novamente."));
        return;
      }
      token.current = null;
      setConcluido(true);
    } catch {
      setErro("Falha de conexão com o servidor. Tente novamente.");
    } finally {
      setEnviando(false);
    }
  }

  const campo =
    "mt-2 block w-full rounded-[10px] border border-branco/15 bg-tinta-950 px-4 py-3 text-branco outline-none focus:border-ciano";

  return (
    <div className="space-y-5">
      {concluido ? (
        <p role="status" className="text-sm leading-relaxed text-branco/80">{mensagens[modo].sucesso}</p>
      ) : (
        <form method="post" onSubmit={enviar} className="space-y-5">
          {solicitacao ? (
            <label className="block text-sm">E-mail
              <input name="email" type="email" disabled={!hidratado} required maxLength={180} autoComplete="email" className={campo} />
            </label>
          ) : (
            <>
              <label className="block text-sm">Nova senha
                <input name="senha" type="password" disabled={!hidratado} required minLength={12} maxLength={200} autoComplete="new-password" className={campo} />
              </label>
              <label className="block text-sm">Confirme a senha
                <input name="confirmacao" type="password" disabled={!hidratado} required minLength={12} maxLength={200} autoComplete="new-password" className={campo} />
              </label>
            </>
          )}
          {erro && <p role="alert" className="rounded-lg border border-negativo/40 bg-negativo/10 p-3 text-sm text-negativo">{erro}</p>}
          <button type="submit" disabled={!hidratado || enviando} className="w-full rounded-[10px] bg-[#3F39BD] px-6 py-3.5 text-sm font-medium text-branco hover:bg-[#322DA0] disabled:opacity-50">
            {enviando ? "Enviando…" : mensagens[modo].acao}
          </button>
        </form>
      )}
      <Link href="/admin/login" className="inline-block text-sm text-ciano underline">
        {concluido ? "Entrar no painel" : "Voltar ao login"}
      </Link>
      {!concluido && modo === "redefinir" && (
        <Link href="/admin/recuperar" className="ml-5 inline-block text-sm text-ciano underline">Solicitar novo link</Link>
      )}
    </div>
  );
}
