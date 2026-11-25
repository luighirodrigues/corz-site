"use client";

import { useState, type FormEvent } from "react";
import { clsx } from "clsx";
import { marcarConversao } from "@/components/sistema/Medicao";
import type { Material } from "@/conteudo/materiais";

const UNIDADES = ["1 a 5", "6 a 20", "21 a 50", "51 a 200", "Mais de 200"];
const OBRIGATORIOS = ["nome", "email", "empresa", "cargo", "unidades"] as const;

export const chaveLiberado = (slug: string) => `corz-material:${slug}`;

/**
 * Formulário que libera o PDF de um material.
 *
 * O lead vai para a mesma rota dos outros formulários (`/api/leads`),
 * com origem MATERIAL e o título do material em "interesse". Só depois
 * da resposta o arquivo é baixado. Usado na janela dos artigos e
 * direto na página de cada material.
 */
export default function FormularioDownload({
  material,
  idTitulo,
  textoBotao = "Baixar o PDF",
  liberadoInicial = false,
  claro = true,
}: {
  material: Material;
  /** id do título que nomeia o bloco, para o leitor de tela. */
  idTitulo?: string;
  textoBotao?: string;
  liberadoInicial?: boolean;
  /** Superfície clara (padrão) ou escura. */
  claro?: boolean;
}) {
  const [estado, setEstado] = useState<"inicial" | "enviando" | "liberado">(
    liberadoInicial ? "liberado" : "inicial"
  );
  const [erros, setErros] = useState<Record<string, string>>({});
  const [mensagemErro, setMensagemErro] = useState("");

  function baixar() {
    const a = document.createElement("a");
    a.href = material.arquivo;
    a.download = material.nomeArquivo;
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
    if (!dados.aceite) novos.aceite = "Marque para continuar.";
    setErros(novos);
    if (Object.keys(novos).length) {
      setMensagemErro("Preencha os campos marcados para liberar o download do PDF.");
      return;
    }

    setEstado("enviando");
    setMensagemErro("");
    try {
      const resposta = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome: dados.nome,
          email: dados.email,
          empresa: dados.empresa,
          cargo: dados.cargo,
          telefone: dados.telefone,
          interesse: `Material: ${material.titulo}`,
          mensagem: `Número de unidades: ${dados.unidades}`,
          origem: "MATERIAL",
          pagina: window.location.pathname,
          site: dados.site,
        }),
      });
      if (resposta.status === 422) {
        const corpo = await resposta.json();
        setErros(corpo.erros ?? {});
        setMensagemErro("Revise os campos marcados.");
        setEstado("inicial");
        return;
      }
      if (resposta.ok) marcarConversao("gerar_lead", { formulario: "material", material: material.slug });
    } catch {
      /* Falha de rede ou do servidor não segura o material: o visitante
         preencheu tudo certo e perder um lead é melhor que travar o PDF. */
    }
    localStorage.setItem(chaveLiberado(material.slug), "1");
    setEstado("liberado");
    baixar();
  }

  if (estado === "liberado") {
    return (
      <div className="text-center" role="status">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-[#EBEAFB] text-[#3F39BD]">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </div>
        <p id={idTitulo} className="mt-5 font-display text-[1.375rem] font-bold tracking-[-0.02em] text-tinta-900">
          O download do PDF começou
        </p>
        <p className="mx-auto mt-3 max-w-[40ch] text-[0.9375rem] leading-relaxed text-tinta-900/65">
          Se o arquivo não abriu, baixe por aqui.
        </p>
        <a
          href={material.arquivo}
          download={material.nomeArquivo}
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
  const rotulo = clsx("text-[0.8125rem]", claro ? "text-tinta-900/65" : "text-branco/70");

  return (
    <form onSubmit={aoEnviar} noValidate className="grid gap-4">
      <div aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
        <input name="site" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={rotulo}>Nome<input name="nome" autoComplete="name" className={campo("nome")} /></label>
        <label className={rotulo}>E-mail de trabalho<input name="email" type="email" autoComplete="email" className={campo("email")} /></label>
        <label className={rotulo}>Empresa<input name="empresa" autoComplete="organization" className={campo("empresa")} /></label>
        <label className={rotulo}>Cargo<input name="cargo" autoComplete="organization-title" className={campo("cargo")} /></label>
        <label className={rotulo}>
          Número de unidades
          <select name="unidades" defaultValue="" className={campo("unidades")}>
            <option value="" disabled>Selecione</option>
            {UNIDADES.map((u) => <option key={u}>{u}</option>)}
          </select>
        </label>
        <label className={rotulo}>
          Telefone <span className="opacity-60">opcional</span>
          <input name="telefone" type="tel" autoComplete="tel" className={campo("telefone")} />
        </label>
      </div>
      <label
        className={clsx(
          "flex items-start gap-3 text-[0.8125rem] leading-relaxed",
          erros.aceite ? "text-negativo" : claro ? "text-tinta-900/65" : "text-branco/70"
        )}
      >
        <input type="checkbox" name="aceite" className="mt-1 h-4 w-4 flex-none accent-[#3F39BD]" />
        <span>
          Concordo que a CORZ use estes dados para enviar o material e entrar em contato, conforme a{" "}
          <a href="/legal/privacidade" className={clsx("underline underline-offset-2", claro ? "text-[#3F39BD]" : "text-branco")}>
            Política de Privacidade
          </a>
          .
        </span>
      </label>
      {mensagemErro && <p role="alert" className="text-[0.875rem] text-negativo">{mensagemErro}</p>}
      <button
        type="submit"
        disabled={estado === "enviando"}
        data-cursor="acao"
        className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-[10px] bg-[#3F39BD] px-6 py-4 text-[0.9375rem] tracking-[0.03em] text-branco transition-colors duration-300 hover:bg-[#322DA0] disabled:opacity-50"
      >
        <IconeBaixar />
        {estado === "enviando" ? "Liberando o PDF…" : textoBotao}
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
