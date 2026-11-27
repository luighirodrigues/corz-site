"use client";

import { useId, useRef } from "react";
import { clsx } from "clsx";
import FormularioDownload, { IconeBaixar } from "@/components/blocos/FormularioDownload";
import type { Material } from "@/conteudo/materiais";

/**
 * Chamada para um material com formulário de desbloqueio em janela.
 * `variante="bloco"` vai no meio do texto; `"lateral"` na coluna do artigo.
 */
export default function MaterialDownload({
  material,
  variante,
}: {
  material: Material;
  variante: "bloco" | "lateral" | "catalogo";
}) {
  const janela = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  const textoBotao = variante === "catalogo" ? "Baixar o PDF" : "Receba o material";

  function abrir() {
    janela.current?.showModal();
  }
  const fechar = () => janela.current?.close();

  const botao = (claro: boolean, cheio = false) => (
    <button
      type="button"
      onClick={abrir}
      data-cursor="acao"
      className={clsx(
        "inline-flex items-center justify-center gap-2 rounded-[10px] px-5 py-3 text-[0.9375rem] font-normal tracking-[0.03em] transition-colors duration-300",
        claro ? "bg-branco text-tinta-950 hover:bg-[#DFE6FB]" : "bg-[#3F39BD] text-branco hover:bg-[#322DA0]",
        cheio && "w-full"
      )}
    >
      <IconeBaixar />
      {textoBotao}
    </button>
  );

  return (
    <>
      {variante === "bloco" ? (
        <aside
          aria-label={`Material: ${material.titulo}`}
          className="my-12 grid overflow-hidden rounded-[14px] bg-tinta-950 text-branco sm:grid-cols-[220px_1fr]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={material.capa} alt="" className="aspect-[16/9] h-full w-full object-cover sm:aspect-auto" />
          <div className="p-7">
            <p className="font-display text-[1.375rem] font-bold leading-tight tracking-[-0.02em]">{material.titulo}</p>
            <p className="mt-3 text-[1rem] leading-relaxed text-branco/65">{material.descricao}</p>
            <p className="mt-2 text-[0.8125rem] text-branco/45">{material.formato}</p>
            <div className="mt-5">{botao(true)}</div>
          </div>
        </aside>
      ) : variante === "catalogo" ? (
        <article className="flex flex-col overflow-hidden rounded-[14px] border border-petroleo/14 bg-branco">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={material.capa} alt="" loading="lazy" className="aspect-[16/9] w-full object-cover" />
          <div className="flex flex-1 flex-col p-6 sm:p-7">
            <p className="text-sm text-[#3F39BD]">{material.formato}</p>
            <h2 className="mt-2 font-display text-2xl font-bold leading-tight tracking-[-0.03em] text-tinta-900">{material.titulo}</h2>
            <p className="mt-3 text-tinta-900/65">{material.descricao}</p>
            <div className="mt-auto pt-6">{botao(false)}</div>
          </div>
        </article>
      ) : (
        <div className="overflow-hidden rounded-[10px] border border-petroleo/14 bg-branco">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={material.capa} alt="" className="aspect-[16/9] w-full object-cover" />
          <div className="p-6">
            <p className="font-display text-[1.0625rem] font-semibold leading-snug tracking-[-0.02em] text-tinta-900">
              {material.titulo}
            </p>
            <p className="mt-1 text-[0.8125rem] text-tinta-900/50">{material.formato}</p>
            <div className="mt-5">{botao(false, true)}</div>
          </div>
        </div>
      )}

      <dialog
        ref={janela}
        aria-labelledby={idTitulo}
        onClick={(e) => e.target === janela.current && fechar()}
        className="m-auto w-[calc(100%-2.5rem)] max-w-[600px] rounded-[16px] bg-branco p-0 text-tinta-900 backdrop:bg-tinta-950/60 backdrop:backdrop-blur-sm"
      >
        <div className="relative max-h-[calc(100dvh-2.5rem)] overflow-y-auto p-6 sm:p-7">
          <button
            type="button"
            onClick={fechar}
            aria-label="Fechar"
            className="absolute right-3.5 top-3.5 z-10 grid h-10 w-10 place-items-center rounded-[8px] text-tinta-900/60 transition-colors hover:bg-papel-050"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>

          <div className="mb-6 flex items-center gap-4 pr-10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={material.capa} alt="" loading="lazy" className="h-[62px] w-[88px] flex-none rounded-[8px] object-cover" />
            <h2 id={idTitulo} className="font-display text-[1.3125rem] font-bold leading-tight tracking-[-0.02em]">
              {material.titulo}
            </h2>
          </div>
          <FormularioDownload material={material} textoBotao={textoBotao} />
        </div>
      </dialog>
    </>
  );
}
