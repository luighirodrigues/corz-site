"use client";

import { useRef, useState, type FormEvent } from "react";
import { clsx } from "clsx";
import { Rotulo } from "@/components/sistema/primitivos";
import { marcarConversao } from "@/components/sistema/Medicao";
import { site } from "@/conteudo/site";
import { CATEGORIAS_CHAMADO } from "@/lib/categorias-chamado";

type Integracao = "triagem" | "pendente" | "enviado" | "falhou" | "incerto" | "enviando" | "descartado";

type Conclusao = { protocolo: string; integracao?: Integracao };

const AVISO_INTEGRACAO: Record<Exclude<Integracao, "enviado">, string> = {
  triagem:
    "Recebemos sua solicitação e ela já está registrada com o protocolo acima. Nossa equipe fará a conferência do cadastro antes do encaminhamento — não é preciso reenviar.",
  pendente:
    "Recebemos sua solicitação e ela já está registrada com o protocolo acima. O envio ao sistema de atendimento está na fila e será concluído automaticamente — não é preciso reenviar.",
  enviando:
    "Recebemos sua solicitação e ela já está registrada com o protocolo acima. O envio ao sistema de atendimento está em andamento — não é preciso reenviar.",
  falhou:
    "A solicitação foi registrada. Guarde o protocolo e entre em contato com o suporte para confirmar o atendimento.",
  incerto:
    "Recebemos sua solicitação e ela está registrada com o protocolo acima. O sistema de atendimento não confirmou o envio; nossa equipe vai conferir antes de qualquer novo envio — não é preciso reenviar.",
  descartado:
    "Sua solicitação foi registrada com o protocolo acima e seguirá em atendimento pela equipe.",
};

const CRITICIDADES = [
  {
    valor: "parada-total",
    rotulo: "Parada total",
    ajuda: "A unidade não opera",
    cor: "#B44A5C",
  },
  {
    valor: "degradado",
    rotulo: "Degradado",
    ajuda: "Opera com falha ou lentidão",
    cor: "#E3A21A",
  },
  {
    valor: "duvida",
    rotulo: "Dúvida ou solicitação",
    ajuda: "Sem impacto na operação",
    cor: "#6993E3",
  },
];

function digitosDoDocumento(valor: string) {
  return valor.replace(/\D/g, "");
}

function documentoValido(valor: string) {
  if (!/^[0-9./\s-]{1,24}$/.test(valor)) return false;
  const digitos = digitosDoDocumento(valor);
  return /^(\d{11}|\d{14})$/.test(digitos) && !/^(\d)\1+$/.test(digitos);
}

export default function FormularioChamado({
  integracaoOmnisystem = false,
}: {
  integracaoOmnisystem?: boolean;
}) {
  const [estado, setEstado] = useState<
    "inicial" | "enviando" | "enviado" | "erro"
  >("inicial");
  const [conclusao, setConclusao] = useState<Conclusao | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [mensagemErro, setMensagemErro] = useState("");
  const [criticidade, setCriticidade] = useState("degradado");
  const [documento, setDocumento] = useState("");
  const ultimoEnvio = useRef<{ corpo: string; chave: string } | null>(null);
  const enviando = useRef(false);

  function limparErroDocumento() {
    setErros((atuais) => {
      if (!atuais.documento) return atuais;
      const proximos = { ...atuais };
      delete proximos.documento;
      return proximos;
    });
  }

  function aoEditarDocumento(valor: string) {
    setDocumento(valor);
    limparErroDocumento();
  }

  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando.current) return;

    const dados = Object.fromEntries(new FormData(evento.currentTarget));
    const documentoAtual = typeof dados.documento === "string" ? dados.documento : "";
    if (integracaoOmnisystem && !documentoValido(documentoAtual)) {
      setErros((atuais) => ({
        ...atuais,
        documento: documentoAtual.trim()
          ? "Informe um CPF ou CNPJ válido."
          : "Informe o CPF ou CNPJ do cadastro.",
      }));
      return;
    }

    enviando.current = true;
    setEstado("enviando");
    setErros({});
    setMensagemErro("");

    try {
      const corpo = JSON.stringify(dados);
      if (ultimoEnvio.current?.corpo !== corpo) ultimoEnvio.current = { corpo, chave: crypto.randomUUID() };
      const resposta = await fetch("/api/chamados", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": ultimoEnvio.current.chave },
        body: corpo,
      });
      const json = await resposta.json();

      if (resposta.ok && json.ok) {
        marcarConversao("abrir_chamado", { formulario: "suporte" });
        setConclusao({ protocolo: json.protocolo, integracao: json.integracao });
        setEstado("enviado");
        return;
      }
      if (json.erros) setErros(json.erros);
      setMensagemErro(json.erro ?? "Revise os campos destacados.");
      setEstado("erro");
    } catch {
      setMensagemErro(
        "Falha de conexão. Se a operação estiver parada, ligue para " +
          site.telefone +
          "."
      );
      setEstado("erro");
    } finally {
      enviando.current = false;
    }
  }

  if (estado === "enviado" && conclusao) {
    const integracaoEmAndamento =
      conclusao.integracao && conclusao.integracao !== "enviado"
        ? conclusao.integracao
        : null;
    const aberto = integracaoEmAndamento === null;
    return (
      <div
        role="status"
        className={clsx(
          "rounded-[12px] border p-8",
          aberto
            ? "border-positivo/40 bg-positivo/[0.06]"
            : "border-petroleo/20 bg-branco"
        )}
      >
        <Rotulo cor="petroleo">
          {aberto ? "Chamado aberto" : "Solicitação recebida"}
        </Rotulo>
        <p className="mt-5 font-mono text-[1.75rem] font-bold tracking-[0.02em] text-tinta-900">
          {conclusao.protocolo}
        </p>
        <p className="mt-4 max-w-[52ch] text-[0.9375rem] leading-relaxed text-tinta-900/70">
          {integracaoEmAndamento ? (
            <>
              {AVISO_INTEGRACAO[integracaoEmAndamento]}{" "}
              Para parada total ou retorno imediato, ligue para{" "}
              <a
                href={`tel:${site.telefoneE164}`}
                className="font-semibold text-[#3F39BD]"
              >
                {site.telefone}
              </a>{" "}
              ou{" "}
              <a
                href={site.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#3F39BD]"
              >
                chame no WhatsApp
              </a>
              {"."}
            </>
          ) : (
            <>
              Guarde este protocolo. A primeira resposta acontece em até 3
              minutos. Para parada total, ligue também para{" "}
              <a
                href={`tel:${site.telefoneE164}`}
                className="font-semibold text-[#3F39BD]"
              >
                {site.telefone}
              </a>
              {". "}O telefone é o caminho mais rápido para operação parada.
            </>
          )}
        </p>
      </div>
    );
  }

  const campo =
    "mt-2 w-full rounded-[10px] border border-petroleo/20 bg-branco px-4 py-3 text-[0.9375rem] text-tinta-900 outline-none transition-colors duration-200 placeholder:text-tinta-900/30 focus:border-[#3F39BD]";

  return (
    <form onSubmit={aoEnviar} noValidate className="space-y-7">
      <div aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="site-chamado">Não preencha</label>
        <input id="site-chamado" name="site" tabIndex={-1} autoComplete="off" />
      </div>

      <fieldset>
        <legend className="rotulo text-petroleo/60">
          Qual o impacto agora?
        </legend>
        <div className="mt-4 grid gap-px overflow-hidden rounded-[10px] border border-petroleo/16 bg-petroleo/12 sm:grid-cols-3">
          {CRITICIDADES.map((item) => (
            <label
              key={item.valor}
              data-cursor="acao"
              className={clsx(
                "relative flex cursor-pointer flex-col gap-1 bg-branco p-5 transition-colors duration-200",
                criticidade === item.valor ? "bg-papel-050" : "hover:bg-papel-050"
              )}
            >
              <input
                type="radio"
                name="criticidade"
                value={item.valor}
                checked={criticidade === item.valor}
                onChange={() => setCriticidade(item.valor)}
                className="sr-only"
              />
              <span
                aria-hidden
                className={clsx(
                  "absolute left-0 top-0 h-full w-[3px] transition-opacity duration-200",
                  criticidade === item.valor ? "opacity-100" : "opacity-0"
                )}
                style={{ background: item.cor }}
              />
              <span className="font-display text-[1rem] font-semibold tracking-[-0.02em] text-tinta-900">
                {item.rotulo}
              </span>
              <span className="text-[0.8125rem] text-tinta-900/55">
                {item.ajuda}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-5 sm:grid-cols-2">
        <Campo id="nome" rotulo="Seu nome" obrigatorio erro={erros.nome} className={campo} autoComplete="name" />
        <Campo id="empresa" rotulo="Empresa" obrigatorio erro={erros.empresa} className={campo} autoComplete="organization" />
        <Campo id="email" rotulo="E-mail" tipo="email" obrigatorio erro={erros.email} className={campo} autoComplete="email" />
        <Campo id="telefone" rotulo="Telefone para retorno" tipo="tel" obrigatorio erro={erros.telefone} className={campo} autoComplete="tel" />
        <Campo id="unidade" rotulo="Unidade afetada" erro={erros.unidade} className={campo} />
        <div>
          <label htmlFor="categoria" className="rotulo text-petroleo/60">
            Categoria<span className="ml-1 text-negativo">*</span>
          </label>
          <select
            id="categoria"
            name="categoria"
            required
            defaultValue="tecnologia"
            className={campo}
          >
            {Object.entries(CATEGORIAS_CHAMADO).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </div>
      </div>

      {integracaoOmnisystem && (
        <div>
          <label htmlFor="documento" className="rotulo text-petroleo/60">
            CPF ou CNPJ do cadastro
            <span className="ml-1 text-negativo">*</span>
          </label>
          <input
            id="documento"
            name="documento"
            type="text"
            inputMode="numeric"
            maxLength={24}
            required
            autoComplete="off"
            value={documento}
            onChange={(evento) => aoEditarDocumento(evento.target.value)}
            aria-invalid={erros.documento ? true : undefined}
            aria-describedby="documento-ajuda"
            className={clsx(campo, erros.documento && "border-negativo")}
            placeholder="Somente números, com ou sem pontuação"
          />
          <p
            id="documento-ajuda"
            aria-live="polite"
            className={clsx(
              "mt-1.5 text-[0.75rem]",
              erros.documento ? "text-negativo" : "text-tinta-900/45"
            )}
          >
            {erros.documento
              ? erros.documento
              : "Usamos o documento apenas para auxiliar na triagem do atendimento."}
          </p>
        </div>
      )}

      <div>
        <label htmlFor="descricao" className="rotulo text-petroleo/60">
          O que está acontecendo<span className="ml-1 text-negativo">*</span>
        </label>
        <textarea
          id="descricao"
          name="descricao"
          rows={5}
          required
          className={clsx(campo, erros.descricao && "border-negativo")}
          placeholder="Desde quando, quantas unidades afetadas, o que já foi tentado."
        />
        {erros.descricao && (
          <p className="mt-1.5 text-[0.75rem] text-negativo">{erros.descricao}</p>
        )}
      </div>

      {mensagemErro && (
        <p
          role="alert"
          className="rounded-[10px] border border-negativo/40 bg-negativo/[0.06] px-4 py-3 text-[0.875rem] text-negativo"
        >
          {mensagemErro}
        </p>
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <button
          type="submit"
          disabled={estado === "enviando"}
          data-cursor="acao"
          className="inline-flex items-center justify-center rounded-[10px] bg-[#3F39BD] px-7 py-4 text-[0.9375rem] font-normal text-branco transition-colors duration-300 hover:bg-[#322DA0] disabled:opacity-50 tracking-[0.03em]"
        >
          {estado === "enviando" ? "Abrindo chamado…" : "Abrir chamado"}
        </button>
        <a
          href={site.whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          data-cursor="externo"
          className="text-[0.875rem] font-semibold text-tinta-900/70 transition-colors hover:text-[#3F39BD]"
        >
          Operação parada agora? Chame no WhatsApp →
        </a>
      </div>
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
}: {
  id: string;
  rotulo: string;
  tipo?: string;
  obrigatorio?: boolean;
  erro?: string;
  className: string;
  autoComplete?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="rotulo text-petroleo/60">
        {rotulo}
        {obrigatorio && <span className="ml-1 text-negativo">*</span>}
      </label>
      <input
        id={id}
        name={id}
        type={tipo}
        required={obrigatorio}
        autoComplete={autoComplete}
        aria-invalid={erro ? true : undefined}
        className={clsx(className, erro && "border-negativo")}
      />
      {erro && <p className="mt-1.5 text-[0.75rem] text-negativo">{erro}</p>}
    </div>
  );
}
