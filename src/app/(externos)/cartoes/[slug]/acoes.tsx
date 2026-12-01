"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { IconeCartao } from "./icone";
import estilos from "./cartao.module.css";

export function JanelaCartao({ botao, className, titulo, children }: {
  botao: ReactNode;
  className: string;
  titulo: string;
  children: ReactNode;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();

  return (
    <>
      <button type="button" className={className} aria-haspopup="dialog" onClick={() => dialogo.current?.showModal()}>{botao}</button>
      <dialog ref={dialogo} className={estilos.janela} aria-labelledby={idTitulo} onClick={(evento) => {
        if (evento.target === evento.currentTarget) evento.currentTarget.close();
      }}>
        <div className={estilos.janelaPainel}>
          <button type="button" className={estilos.fechar} aria-label="Fechar" onClick={() => dialogo.current?.close()}>
            <IconeCartao nome="fechar" />
          </button>
          <h2 id={idTitulo}>{titulo}</h2>
          {children}
        </div>
      </dialog>
    </>
  );
}

export function Compartilhar({ nome, endereco }: { nome: string; endereco: string }) {
  const [mensagem, setMensagem] = useState("");
  async function compartilhar() {
    try {
      if (navigator.share) {
        await navigator.share({ title: nome, url: endereco });
      } else {
        await navigator.clipboard.writeText(endereco);
        setMensagem("Link copiado.");
      }
    } catch (erro) {
      if (!(erro instanceof DOMException && erro.name === "AbortError")) setMensagem("Copie o endereço exibido no navegador.");
    }
  }
  return (
    <div className={estilos.compartilhar}>
      <button type="button" className={estilos.acao} onClick={compartilhar}>
        <IconeCartao nome="enviar" />Enviar cartão
      </button>
      <span className={estilos.aviso} role="status">{mensagem}</span>
    </div>
  );
}

export function TrocarContato({ nome, whatsapp }: { nome: string; whatsapp: string }) {
  const [erro, setErro] = useState("");
  const primeiroNome = nome.split(/\s+/)[0];

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const campos = new FormData(evento.currentTarget);
    const nomeVisitante = String(campos.get("nome") ?? "").trim();
    const email = String(campos.get("email") ?? "").trim();
    const telefone = String(campos.get("telefone") ?? "").trim();
    if (!nomeVisitante || (!email && telefone.replace(/\D/g, "").length < 7)) {
      setErro("Preencha seu nome e informe um e-mail ou telefone.");
      return;
    }

    const destino = new URL(whatsapp);
    const mensagem = [`Olá, ${primeiroNome}! Quero trocar contato com você.`, `Nome: ${nomeVisitante}`,
      email && `E-mail: ${email}`, telefone && `Telefone: ${telefone}`].filter(Boolean).join("\n");
    destino.searchParams.set("text", mensagem);
    setErro("");
    window.open(destino.href, "_blank", "noopener,noreferrer");
  }

  return (
    <div className={estilos.troca}>
      <span><strong>Troque contato comigo</strong><small>Envie seus dados para {primeiroNome}</small></span>
      <JanelaCartao botao="Trocar contato" className={estilos.botaoClaro} titulo="Trocar contato">
        <form className={estilos.formulario} onSubmit={enviar}>
          <label>Nome e empresa<input name="nome" autoComplete="name" maxLength={120} required /></label>
          <label>E-mail<input name="email" type="email" autoComplete="email" maxLength={180} /></label>
          <label>Celular<input name="telefone" type="tel" autoComplete="tel" maxLength={40} /></label>
          {erro && <p role="alert">{erro}</p>}
          <button type="submit" className={estilos.salvar}>Abrir WhatsApp com meus dados</button>
        </form>
      </JanelaCartao>
    </div>
  );
}

export function CopiarPix({ chave }: { chave: string }) {
  const [mensagem, setMensagem] = useState("");
  async function copiar() {
    try {
      await navigator.clipboard.writeText(chave);
      setMensagem("Chave copiada.");
    } catch {
      setMensagem("Selecione a chave acima para copiá-la.");
    }
  }
  return <><button type="button" className={estilos.salvar} onClick={copiar}>Copiar chave Pix</button><span role="status">{mensagem}</span></>;
}
