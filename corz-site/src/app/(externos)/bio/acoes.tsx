"use client";

import { useState } from "react";
import estilos from "./bio.module.css";

export function AcaoBio({ valor, rotulo, compartilhar = false }: { valor: string; rotulo: string; compartilhar?: boolean }) {
  const [aviso, definirAviso] = useState("");

  async function executar() {
    try {
      if (compartilhar && navigator.share) {
        await navigator.share({ title: "CORZ Tecnologia", url: valor });
        return;
      }
      await navigator.clipboard.writeText(valor);
      definirAviso(compartilhar ? "Link copiado." : "Copiado.");
    } catch (erro) {
      if (erro instanceof DOMException && erro.name === "AbortError") return;
      definirAviso("Não foi possível copiar. Selecione o texto e tente novamente.");
    }
  }

  return (
    <div className={estilos.acao}>
      <button type="button" className={compartilhar ? estilos.compartilhar : estilos.copiar} onClick={executar} aria-label={rotulo}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {compartilhar ? <path d="M12 15V3m-4 4 4-4 4 4M6 12H4v9h16v-9h-2" /> : <path d="M9 8h11v12H9zM15 8V4H5v11h4" />}
        </svg>
      </button>
      <span role="status" className={estilos.retornoAcao}>{aviso}</span>
    </div>
  );
}
