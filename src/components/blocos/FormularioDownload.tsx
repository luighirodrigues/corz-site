"use client";

import { useRef, useState, type FormEvent } from "react";
import { clsx } from "clsx";
import { marcarConversao } from "@/components/sistema/Medicao";
import type { Material } from "@/conteudo/materiais";

const UNIDADES = ["1 a 5", "6 a 20", "21 a 50", "51 a 200", "Mais de 200"];
const OBRIGATORIOS = ["nome", "email", "empresa", "cargo", "unidades"] as const;

export default function FormularioDownload({
  material,
  textoBotao = "Baixar o PDF",
}: {
  material: Material;
  textoBotao?: string;
}) {
  const [enviando, setEnviando] = useState(false);
  const [download, setDownload] = useState<string | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [mensagemErro, setMensagemErro] = useState("");
  const chaveEnvio = useRef<string | null>(null);

  function baixar(link: string) {
    const a = document.createElement("a");
    a.href = link;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dados = Object.fromEntries(new FormData(evento.currentTarget).entries()) as Record<string, string>;

    const novos: Record<string, string> = {};
    for (const c of OBRIGATORIOS) if (!dados[c]?.trim()) novos[c] = "Obrigatório.";
    if (dados.email && !/^\S+@\S+\.\S+$/.test(dados.email)) novos.email = "E-mail inválido.";
    if (material.telefoneObrigatorio && !dados.telefone?.trim()) novos.telefone = "Informe seu telefone.";
    if (!dados.aceite) novos.aceite = "Marque para continuar.";
    setErros(novos);
    if (Object.keys(novos).length) {
      setMensagemErro("Preencha os campos marcados para liberar o download do PDF.");
      return;
    }

    setEnviando(true);
    setMensagemErro("");
    try {
      chaveEnvio.current ??= crypto.randomUUID();
      const resposta = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": chaveEnvio.current },
        body: JSON.stringify({
          nome: dados.nome,
          email: dados.email,
          empresa: dados.empresa,
          cargo: dados.cargo,
          telefone: dados.telefone,
          unidades: dados.unidades,
          aceite: dados.aceite === "on",
          materialId: material.id,
          origem: "MATERIAL",
          pagina: window.location.pathname,
          site: dados.site,
        }),
      });
      const corpo = await resposta.json();
      if (resposta.status === 422) {
        setErros(corpo.erros ?? {});
        setMensagemErro(corpo.erro ?? "Revise os campos marcados.");
        return;
      }
      if (resposta.status === 409 || resposta.status === 410) chaveEnvio.current = null;
      if (!resposta.ok || corpo.ok !== true || typeof corpo.download !== "string"
          || !corpo.download.startsWith("/api/materiais/download/")) {
        setMensagemErro(resposta.status < 500 && corpo.erro
          ? corpo.erro
          : "Não foi possível confirmar o envio. Tente novamente.");
        return;
      }
      setDownload(corpo.download);
      baixar(corpo.download);
      marcarConversao("gerar_lead", { formulario: "material", material: material.slug });
    } catch {
      setMensagemErro("Não foi possível confirmar o envio. Tente novamente.");
    } finally {
      setEnviando(false);
    }
  }

  if (download) {
    return (
      <div className="text-center" role="status">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-[#EBEAFB] text-[#3F39BD]">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </div>
        <h3 className="mt-5 font-display text-[1.375rem] font-bold tracking-[-0.02em] text-tinta-900">
          Seu PDF está liberado
        </h3>
        <p className="mx-auto mt-3 max-w-[40ch] text-[0.9375rem] leading-relaxed text-tinta-900/65">
          O link também vai para o seu e-mail e vale por 24 horas.
        </p>
        <a
          href={download}
          download
          referrerPolicy="no-referrer"
          data-cursor="acao"
          className="mt-6 inline-flex items-center gap-2 rounded-[10px] bg-[#3F39BD] px-5 py-3 text-[0.9375rem] tracking-[0.03em] text-branco transition-colors hover:bg-[#322DA0]"
        >
          <IconeBaixar />
          Baixar o PDF de novo
        </a>
        <div className="mt-8 rounded-[12px] bg-papel-050 p-5 text-left">
          <p className="font-display text-[1.0625rem] font-semibold tracking-[-0.02em] text-tinta-900">
            Quer ver isso aplicado na sua operação?
          </p>
          <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-tinta-900/65">
            A CORZ faz um diagnóstico gratuito da rede, da nuvem e da segurança das suas unidades.
          </p>
          <a href="/contato" className="mt-3 inline-block text-[0.9375rem] text-[#3F39BD] underline underline-offset-4">
            Solicitar diagnóstico
          </a>
        </div>
      </div>
    );
  }

  const campo = (nome: string) =>
    clsx(
      "mt-2 w-full rounded-[10px] border bg-branco px-4 py-3 text-[0.9375rem] text-tinta-900 outline-none transition-colors duration-200 focus:border-[#3F39BD]",
      erros[nome] ? "border-negativo" : "border-petroleo/20"
    );
  const rotulo = "text-[0.8125rem] text-tinta-900/65";

  return (
    <form onSubmit={aoEnviar} noValidate aria-busy={enviando} className="grid gap-4">
      <div aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
        <input name="site" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={rotulo}>Nome<input name="nome" autoComplete="name" required maxLength={160} aria-invalid={!!erros.nome} className={campo("nome")} /></label>
        <label className={rotulo}>E-mail de trabalho<input name="email" type="email" autoComplete="email" required maxLength={180} aria-invalid={!!erros.email} className={campo("email")} /></label>
        <label className={rotulo}>Empresa<input name="empresa" autoComplete="organization" required maxLength={160} aria-invalid={!!erros.empresa} className={campo("empresa")} /></label>
        <label className={rotulo}>Cargo<input name="cargo" autoComplete="organization-title" required maxLength={120} aria-invalid={!!erros.cargo} className={campo("cargo")} /></label>
        <label className={rotulo}>
          Número de unidades
          <select name="unidades" defaultValue="" required aria-invalid={!!erros.unidades} className={campo("unidades")}>
            <option value="" disabled>Selecione</option>
            {UNIDADES.map((u) => <option key={u}>{u}</option>)}
          </select>
        </label>
        <label className={rotulo}>
          Telefone {!material.telefoneObrigatorio && <span className="opacity-60">opcional</span>}
          <input name="telefone" type="tel" autoComplete="tel" required={material.telefoneObrigatorio} maxLength={40} aria-invalid={!!erros.telefone} className={campo("telefone")} />
        </label>
      </div>
      <label
        className={clsx(
          "flex items-start gap-3 text-[0.8125rem] leading-relaxed",
          erros.aceite ? "text-negativo" : "text-tinta-900/65"
        )}
      >
        <input type="checkbox" name="aceite" required aria-invalid={!!erros.aceite} className="mt-1 h-4 w-4 flex-none accent-[#3F39BD]" />
        <span>
          Concordo que a CORZ use estes dados para enviar o material e entrar em contato, conforme a{" "}
          <a href="/legal/privacidade" className="text-[#3F39BD] underline underline-offset-2">
            Política de Privacidade
          </a>
          .
        </span>
      </label>
      {mensagemErro && <p role="alert" className="text-[0.875rem] text-negativo">{mensagemErro}</p>}
      <button
        type="submit"
        disabled={enviando}
        data-cursor="acao"
        className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-[10px] bg-[#3F39BD] px-6 py-4 text-[0.9375rem] tracking-[0.03em] text-branco transition-colors duration-300 hover:bg-[#322DA0] disabled:opacity-50"
      >
        <IconeBaixar />
        {enviando ? "Liberando o PDF…" : textoBotao}
      </button>
    </form>
  );
}

export function IconeBaixar() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3v12M7 10l5 5 5-5M4 17v3h16v-3" />
    </svg>
  );
}
