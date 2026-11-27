"use client";

import { useRef, useState, type FormEvent } from "react";
import { clsx } from "clsx";
import { Rotulo } from "@/components/sistema/primitivos";
import { marcarConversao } from "@/components/sistema/Medicao";
import { AREAS_CANDIDATURA } from "@/lib/validacao";

/**
 * Candidatura do "Trabalhe conosco".
 *
 * Diferente do formulário comercial: e-mail pessoal serve, não há campo
 * de empresa, e o currículo vai anexado (PDF, DOC ou DOCX até 5 MB),
 * junto com LinkedIn e Instagram opcionais. Envia por multipart para
 * /api/candidaturas, que confirma o recebimento após armazenar o currículo.
 */

type Estado = "inicial" | "enviando" | "enviado" | "erro";

const LIMITE = 5 * 1024 * 1024;

export default function FormularioCandidatura() {
  const [estado, setEstado] = useState<Estado>("inicial");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [mensagemErro, setMensagemErro] = useState("");
  const [arquivo, setArquivo] = useState<string>("");
  const entradaArquivo = useRef<HTMLInputElement>(null);
  const chaveEnvio = useRef<string | null>(null);
  const enviando = useRef(false);

  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando.current) return;
    setErros({});
    setMensagemErro("");

    const formulario = new FormData(evento.currentTarget);
    const cv = formulario.get("curriculo");
    if (cv instanceof File && cv.size > LIMITE) {
      setErros({ curriculo: "O arquivo passa de 5 MB." });
      setEstado("erro");
      return;
    }

    enviando.current = true;
    setEstado("enviando");
    try {
      chaveEnvio.current ??= crypto.randomUUID();
      const resposta = await fetch("/api/candidaturas", {
        method: "POST",
        headers: { "Idempotency-Key": chaveEnvio.current },
        body: formulario,
      });
      const dados = await resposta.json();
      if (resposta.ok && dados.ok) {
        marcarConversao("gerar_lead", { formulario: "candidatura" });
        setEstado("enviado");
        return;
      }
      if (dados.erros) setErros(dados.erros);
      setMensagemErro(dados.erro ?? "Não foi possível enviar. Revise os campos destacados.");
      setEstado("erro");
    } catch {
      setMensagemErro("Falha de conexão. Tente novamente em alguns minutos.");
      setEstado("erro");
    } finally {
      enviando.current = false;
    }
  }

  if (estado === "enviado") {
    return (
      <div className="rounded-[12px] border border-positivo/40 bg-positivo/[0.06] p-8">
        <p className="font-display text-[1.5rem] font-bold leading-snug tracking-[-0.02em] text-tinta-900">
          Sua candidatura chegou até nós.
        </p>
        <p className="mt-3 max-w-[46ch] text-[0.9375rem] leading-relaxed text-tinta-900/70">
          O currículo fica no nosso cadastro e entramos em contato quando
          houver uma vaga na sua área.
        </p>
      </div>
    );
  }

  const campo =
    "mt-2 w-full rounded-[10px] border border-petroleo/20 bg-branco px-4 py-3 text-[1rem] text-tinta-900 outline-none transition-colors duration-200 placeholder:text-tinta-900/35 focus:border-[#3F39BD]";

  return (
    <form onSubmit={aoEnviar} noValidate encType="multipart/form-data" className="space-y-6">
      <div>
        <Rotulo cor="petroleo">Envie sua candidatura</Rotulo>
        <p className="mt-4 max-w-[46ch] text-[0.9375rem] leading-relaxed text-tinta-900/65">
          Escolha a área, anexe o currículo e, se quiser, deixe seus perfis.
        </p>
      </div>

      <div aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="cand-site">Não preencha este campo</label>
        <input id="cand-site" name="site" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Campo id="nome" rotulo="Nome" obrigatorio erro={erros.nome} className={campo} autoComplete="name" />
        <Campo id="email" rotulo="E-mail" tipo="email" obrigatorio erro={erros.email} className={campo} autoComplete="email" />
        <Campo id="telefone" rotulo="Telefone ou WhatsApp" tipo="tel" erro={erros.telefone} className={campo} autoComplete="tel" />
        <div>
          <label htmlFor="cand-area" className="rotulo text-petroleo/60">
            Área de interesse<span className="ml-1 text-negativo">*</span>
          </label>
          <select
            id="cand-area"
            name="area"
            required
            defaultValue=""
            aria-invalid={erros.area ? true : undefined}
            aria-describedby={erros.area ? "cand-area-erro" : undefined}
            className={clsx(campo, erros.area && "border-negativo")}
          >
            <option value="" disabled>
              Selecione
            </option>
            {AREAS_CANDIDATURA.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          {erros.area && (
            <p id="cand-area-erro" className="mt-1.5 text-[0.875rem] text-negativo">
              {erros.area}
            </p>
          )}
        </div>
        <Campo id="linkedin" rotulo="LinkedIn" erro={erros.linkedin} className={campo} placeholder="linkedin.com/in/seu-perfil" />
        <Campo id="instagram" rotulo="Instagram" erro={erros.instagram} className={campo} placeholder="@seuperfil" />
      </div>

      <div>
        <span className="rotulo text-petroleo/60">
          Currículo<span className="ml-1 text-negativo">*</span>
        </span>
        <label
          htmlFor="cand-curriculo"
          className={clsx(
            "mt-2 flex min-h-12 cursor-pointer items-center justify-between gap-4 rounded-[10px] border border-dashed bg-branco px-4 py-3 transition-colors duration-200 hover:border-[#3F39BD]",
            erros.curriculo ? "border-negativo" : "border-petroleo/30"
          )}
        >
          <span className={clsx("truncate text-[1rem]", arquivo ? "text-tinta-900" : "text-tinta-900/50")}>
            {arquivo || "Anexar PDF, DOC ou DOCX (até 5 MB)"}
          </span>
          <span className="shrink-0 rounded-[8px] bg-[#3F39BD] px-4 py-2 text-[0.875rem] font-normal tracking-[0.03em] text-branco">
            {arquivo ? "Trocar arquivo" : "Escolher arquivo"}
          </span>
        </label>
        <input
          ref={entradaArquivo}
          id="cand-curriculo"
          name="curriculo"
          type="file"
          required
          accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          aria-invalid={erros.curriculo ? true : undefined}
          aria-describedby={erros.curriculo ? "cand-curriculo-erro" : undefined}
          className="sr-only"
          onChange={(e) => setArquivo(e.currentTarget.files?.[0]?.name ?? "")}
        />
        {erros.curriculo && (
          <p id="cand-curriculo-erro" className="mt-1.5 text-[0.875rem] text-negativo">
            {erros.curriculo}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="cand-mensagem" className="rotulo text-petroleo/60">
          Mensagem
        </label>
        <textarea
          id="cand-mensagem"
          name="mensagem"
          rows={4}
          className={campo}
          placeholder="Sua experiência, o que você já resolveu, disponibilidade."
        />
      </div>

      {mensagemErro && (
        <p role="alert" className="rounded-[10px] border border-negativo/40 bg-negativo/[0.06] px-4 py-3 text-[0.875rem] text-negativo">
          {mensagemErro}
        </p>
      )}

      <button
        type="submit"
        disabled={estado === "enviando"}
        className="inline-flex w-full items-center justify-center gap-2.5 rounded-[10px] bg-[#3F39BD] px-6 py-4 text-[0.9375rem] font-normal tracking-[0.03em] text-branco transition-colors duration-300 hover:bg-[#322DA0] disabled:opacity-50 sm:w-auto"
      >
        {estado === "enviando" ? "Enviando…" : "Enviar candidatura"}
      </button>

      <p className="text-[0.8125rem] leading-relaxed text-tinta-900/55">
        Ao enviar, você concorda com o tratamento dos seus dados para fins de
        recrutamento, conforme a nossa Política de Privacidade.
      </p>
    </form>
  );
}

function Campo({
  id,
  rotulo,
  tipo = "text",
  obrigatorio,
  erro,
  className,
  autoComplete,
  placeholder,
}: {
  id: string;
  rotulo: string;
  tipo?: string;
  obrigatorio?: boolean;
  erro?: string;
  className: string;
  autoComplete?: string;
  placeholder?: string;
}) {
  const idCampo = `cand-${id}`;
  return (
    <div>
      <label htmlFor={idCampo} className="rotulo text-petroleo/60">
        {rotulo}
        {obrigatorio && <span className="ml-1 text-negativo">*</span>}
      </label>
      <input
        id={idCampo}
        name={id}
        type={tipo}
        required={obrigatorio}
        autoComplete={autoComplete}
        placeholder={placeholder}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? `${idCampo}-erro` : undefined}
        className={clsx(className, erro && "border-negativo")}
      />
      {erro && (
        <p id={`${idCampo}-erro`} className="mt-1.5 text-[0.875rem] text-negativo">
          {erro}
        </p>
      )}
    </div>
  );
}
