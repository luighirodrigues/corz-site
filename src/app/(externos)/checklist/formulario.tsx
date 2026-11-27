"use client";

import { useRef, useState, type FormEvent } from "react";
import { enviarChecklist, type CamposChecklist } from "./captura";
import { IconeDownload } from "./icone-download";

const obrigatorios = ["nome", "email", "empresa", "cargo", "unidades", "aceite"] as const;
const emailValido = /^\S+@\S+\.\S+$/;
const unidades = ["1 a 5", "6 a 20", "21 a 50", "51 a 200", "Mais de 200"];

export function FormularioChecklist() {
  const chave = useRef<string | null>(null);
  const impressao = useRef<string | null>(null);
  const enviando = useRef(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [invalidos, setInvalidos] = useState<readonly string[]>([]);
  const [confirmacao, setConfirmacao] = useState<{ email: string } | null>(null);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando.current || confirmacao) return;

    const formulario = evento.currentTarget;
    const dados = new FormData(formulario);
    const texto = (campo: keyof CamposChecklist) => String(dados.get(campo) ?? "").trim();
    const campos = {
      nome: texto("nome"),
      email: texto("email"),
      empresa: texto("empresa"),
      cargo: texto("cargo"),
      unidades: texto("unidades"),
      telefone: texto("telefone"),
      site: texto("site"),
    };
    const camposInvalidos = obrigatorios.filter((campo) => {
      if (campo === "aceite") return !dados.has(campo);
      if (campo === "email") return !emailValido.test(campos.email);
      return !campos[campo];
    });
    setInvalidos(camposInvalidos);

    if (camposInvalidos.length) {
      setErro("Preencha os campos marcados para receber o checklist.");
      formulario.querySelector<HTMLElement>(`[name="${camposInvalidos[0]}"]`)?.focus();
      return;
    }

    setErro("");
    enviando.current = true;
    setOcupado(true);

    try {
      /* Mesmos dados, mesma chave: um reenvio depois de resposta perdida
         não vira outro lead. Corrigir qualquer campo gera outra chave. */
      const identificacao = JSON.stringify(campos);
      if (impressao.current !== identificacao || !chave.current) {
        chave.current = crypto.randomUUID();
        impressao.current = identificacao;
      }

      const resultado = await enviarChecklist(campos, new URL(window.location.href), chave.current);
      if (resultado.entrega === "email") {
        setConfirmacao({ email: campos.email });
        const janela = window as Window & { dataLayer?: Array<Record<string, string>> };
        janela.dataLayer?.push({ event: "gerar_lead", formulario: "lp-checklist" });
      } else {
        setErro(resultado.erro);
      }
    } finally {
      enviando.current = false;
      setOcupado(false);
    }
  }

  if (confirmacao) {
    return (
      <div className="cartao-form">
        <div data-etapa="ok" role="status">
          <div className="ok-icone">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </div>
          <h2>Confira seu e-mail</h2>
          <p className="form-sub">
            Recebemos sua solicitação e vamos enviar o checklist para{" "}
            <strong>{confirmacao.email}</strong>. Se não encontrar a mensagem em alguns minutos,
            confira a pasta de spam.
          </p>
          <div className="ok-proximo">
            <p className="ok-titulo">Quer ajuda para fechar as lacunas?</p>
            <p>A CORZ faz um diagnóstico gratuito da rede, da nuvem e da segurança das suas unidades.</p>
            <a href="https://corz.com.br/contato">Solicitar diagnóstico</a>
          </div>
        </div>
      </div>
    );
  }

  const invalido = (campo: string) => invalidos.includes(campo) || undefined;

  return (
    <div className="cartao-form">
      <form id="form-lead" method="post" noValidate aria-labelledby="form-titulo" aria-busy={ocupado} onSubmit={enviar}>
        <div className="armadilha" aria-hidden="true">
          <input name="site" type="text" tabIndex={-1} autoComplete="off" />
        </div>
        <div className="campos">
          <label data-erro={invalido("nome")}>
            Nome
            <input name="nome" autoComplete="name" required aria-invalid={invalido("nome")} />
          </label>
          <label data-erro={invalido("email")}>
            E-mail de trabalho
            <input name="email" type="email" autoComplete="email" required aria-invalid={invalido("email")} />
          </label>
          <label data-erro={invalido("empresa")}>
            Empresa
            <input name="empresa" autoComplete="organization" required aria-invalid={invalido("empresa")} />
          </label>
          <label data-erro={invalido("cargo")}>
            Cargo
            <input name="cargo" autoComplete="organization-title" required aria-invalid={invalido("cargo")} />
          </label>
          <label data-erro={invalido("unidades")}>
            Número de unidades
            <select name="unidades" defaultValue="" required aria-invalid={invalido("unidades")}>
              <option value="" disabled>Selecione</option>
              {unidades.map((faixa) => <option key={faixa}>{faixa}</option>)}
            </select>
          </label>
          <label>
            Telefone <span className="opcional">opcional</span>
            <input name="telefone" type="tel" autoComplete="tel" />
          </label>
        </div>
        <label className="aceite" data-erro={invalido("aceite")}>
          <input type="checkbox" name="aceite" required aria-invalid={invalido("aceite")} />
          <span>
            Concordo que a CORZ use estes dados para enviar o material e entrar em contato, conforme a{" "}
            <a href="https://corz.com.br/legal/privacidade" target="_blank" rel="noopener">Política de Privacidade</a>.
          </span>
        </label>
        <p className="erro" role="alert" hidden={!erro}>{erro}</p>
        <button className="botao botao-cheio" type="submit" disabled={ocupado}>
          <IconeDownload />
          <span>{ocupado ? "Enviando solicitação…" : "Receba o checklist"}</span>
        </button>
      </form>
    </div>
  );
}
