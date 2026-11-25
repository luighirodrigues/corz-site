"use client";

import { useState } from "react";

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
  return <><button type="button" onClick={compartilhar}>Compartilhar cartão</button><span role="status">{mensagem}</span></>;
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
  return <><button type="button" onClick={copiar}>Copiar chave Pix</button><span role="status">{mensagem}</span></>;
}
