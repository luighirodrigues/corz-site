"use client";

import { useEffect, useRef } from "react";
import estilos from "./bio.module.css";

const PECAS = ["esquerda", "direita", "base"] as const;

export function SimboloBio({ arquivo }: { arquivo: string }) {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const simbolo = ref.current;
    if (!simbolo) return;
    const estilo = simbolo.style;

    const reduzido = window.matchMedia("(prefers-reduced-motion: reduce)");
    const ponteiroFino = window.matchMedia("(any-pointer: fine)");
    const desktop = window.matchMedia("(min-width: 960px)");
    let quadro = 0;
    let mx = 0;
    let my = 0;

    function atualizar() {
      if (quadro || reduzido.matches) return;
      quadro = window.requestAnimationFrame(() => {
        quadro = 0;
        const rolagem = desktop.matches ? 0 : Math.min(Math.max(window.scrollY, 0), 600) * 0.28;
        estilo.setProperty("--mx", mx.toFixed(3));
        estilo.setProperty("--my", my.toFixed(3));
        estilo.setProperty("--rolagem", rolagem.toFixed(1) + "px");
      });
    }

    function mover(evento: PointerEvent) {
      if (reduzido.matches || !ponteiroFino.matches || evento.pointerType === "touch") return;
      mx = (evento.clientX / window.innerWidth) * 2 - 1;
      my = (evento.clientY / window.innerHeight) * 2 - 1;
      atualizar();
    }

    function neutralizar() {
      mx = 0;
      my = 0;
      atualizar();
    }

    atualizar();
    window.addEventListener("pointermove", mover, { passive: true });
    window.addEventListener("scroll", atualizar, { passive: true });
    window.addEventListener("blur", neutralizar);
    document.documentElement.addEventListener("pointerleave", neutralizar);
    reduzido.addEventListener("change", neutralizar);
    ponteiroFino.addEventListener("change", neutralizar);
    desktop.addEventListener("change", atualizar);

    return () => {
      window.cancelAnimationFrame(quadro);
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("scroll", atualizar);
      window.removeEventListener("blur", neutralizar);
      document.documentElement.removeEventListener("pointerleave", neutralizar);
      reduzido.removeEventListener("change", neutralizar);
      ponteiroFino.removeEventListener("change", neutralizar);
      desktop.removeEventListener("change", atualizar);
    };
  }, []);

  return (
    <svg ref={ref} className={estilos.simbolo} viewBox="0 0 1931 1484" aria-hidden="true" focusable="false">
      {PECAS.map((peca) => (
        <g key={peca} className={estilos[peca]}>
          <use href={`${arquivo}#${peca}`} />
        </g>
      ))}
    </svg>
  );
}
