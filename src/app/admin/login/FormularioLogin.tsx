"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { apiAdmin } from "@/lib/cliente";
import { useHidratado } from "./useHidratado";

type Etapa = "senha" | "configurar" | "codigo" | "backup";

export default function FormularioLogin({ proximo, inicial }: { proximo: string; inicial: Etapa }) {
  const router = useRouter();
  const hidratado = useHidratado();
  const [etapa, setEtapa] = useState(inicial);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [autenticador, setAutenticador] = useState<{ qr: string; segredo: string } | null>(null);
  const [codigos, setCodigos] = useState<string[]>([]);

  function continuar() {
    router.replace(proximo);
    router.refresh();
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dados = Object.fromEntries(new FormData(evento.currentTarget));
    setEnviando(true);
    setErro("");
    try {
      if (etapa === "senha") {
        const resposta = await apiAdmin("/api/admin/sessao", { corpo: dados });
        if (!resposta.ok) {
          setErro(String(resposta.dados.erro ?? "Não foi possível entrar."));
          return;
        }
        setEtapa(resposta.dados.configurar2fa ? "configurar" : "codigo");
        return;
      }

      const iniciar = etapa === "configurar" && !autenticador;
      const resposta = await apiAdmin("/api/admin/2fa", {
        corpo: iniciar ? { acao: "iniciar" } : { acao: "confirmar", codigo: dados.codigo },
      });
      if (!resposta.ok) {
        if (resposta.status === 401 || resposta.status === 403) {
          setEtapa("senha");
          setAutenticador(null);
        }
        setErro(String(resposta.dados.erro ?? "Não foi possível confirmar o código."));
        return;
      }
      if (iniciar) {
        setAutenticador({ qr: String(resposta.dados.qr), segredo: String(resposta.dados.segredo) });
        return;
      }
      if (Array.isArray(resposta.dados.codigos)) {
        setCodigos(resposta.dados.codigos);
        setAutenticador(null);
        setEtapa("backup");
        return;
      }
      continuar();
    } catch {
      setErro("Falha de conexão com o servidor.");
    } finally {
      setEnviando(false);
    }
  }

  const campo =
    "mt-2 w-full rounded-[10px] border border-branco/15 bg-tinta-950 px-4 py-3 text-branco outline-none focus:border-ciano";
  const botao =
    "w-full rounded-[10px] bg-[#3F39BD] px-6 py-3.5 text-sm font-medium text-branco hover:bg-[#322DA0] disabled:opacity-50";

  if (etapa === "backup") {
    return (
      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold">Códigos de recuperação</h2>
        <p className="text-sm text-branco/70">Guarde estes códigos em um local seguro. Cada código pode ser usado uma vez e esta lista só é exibida agora.</p>
        <ul className="grid gap-1 rounded-lg bg-tinta-950 p-4 text-center font-mono text-sm sm:grid-cols-2">
          {codigos.map((codigo) => <li key={codigo}>{codigo}</li>)}
        </ul>
        <button type="button" onClick={continuar} className={botao}>Continuar para o painel</button>
      </section>
    );
  }

  return (
    <form method="post" onSubmit={enviar} className="space-y-5">
      {etapa === "senha" && <>
        <label className="block text-sm">E-mail
          <input name="email" type="email" disabled={!hidratado} required autoComplete="username" className={campo} />
        </label>
        <label className="block text-sm">Senha
          <input name="senha" type="password" disabled={!hidratado} required autoComplete="current-password" className={campo} />
        </label>
        {/* A recuperação inicia um documento com nonce próprio. */}
        <a href="/admin/recuperar" className="inline-block text-sm text-ciano underline">Esqueci minha senha</a>
      </>}

      {etapa === "configurar" && <>
        <h2 className="font-display text-xl font-bold">Configure o segundo fator</h2>
        <p className="text-sm text-branco/70">
          Abra o aplicativo autenticador do celular para adicionar a conta do painel.
        </p>
        {autenticador && <div className="space-y-2">
          <Image src={autenticador.qr} alt="QR code do aplicativo autenticador" width={240} height={240} unoptimized className="mx-auto rounded-md" />
          <p className="text-sm text-branco/70">Se precisar, digite a chave manualmente.</p>
          <code className="block break-all rounded-md bg-tinta-950 p-2 text-sm">{autenticador.segredo}</code>
        </div>}
      </>}

      {(etapa === "codigo" || autenticador) && <>
        <label className="block text-sm">Código de verificação
          <input name="codigo" disabled={!hidratado} required autoComplete="one-time-code" inputMode={autenticador ? "numeric" : "text"} maxLength={32} className={campo + " font-mono"} />
        </label>
        {etapa === "codigo" && <p className="text-sm text-branco/70">Digite o código do autenticador ou um código de recuperação.</p>}
      </>}

      {erro && <p role="alert" className="rounded-lg border border-negativo/40 bg-negativo/10 p-3 text-sm text-negativo">{erro}</p>}
      <button type="submit" disabled={!hidratado || enviando} className={botao}>
        {enviando ? "Verificando…" : etapa === "senha" ? "Entrar" : etapa === "configurar" && !autenticador ? "Mostrar QR code" : "Confirmar código"}
      </button>
      {etapa !== "senha" && <button type="button" className="text-sm text-ciano underline" onClick={() => {
        setEtapa("senha");
        setAutenticador(null);
        setErro("");
      }}>Voltar ao login</button>}
    </form>
  );
}
