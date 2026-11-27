"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { csrf } from "@/lib/cliente";

export default function FormularioGestao({
  filhos,
  destino,
  metodo = "POST",
  rotulo,
  numeros = [],
  camposBooleanos = [],
  listas = [],
  agrupamento,
  confirmacao,
  limpar = false,
  exigirTotp = false,
}: {
  filhos: ReactNode;
  destino: string;
  metodo?: "POST" | "PATCH" | "DELETE";
  rotulo: string;
  numeros?: string[];
  camposBooleanos?: string[];
  listas?: string[];
  agrupamento?: string;
  confirmacao?: string;
  limpar?: boolean;
  exigirTotp?: boolean;
}) {
  const router = useRouter();
  const [ocupado, alterarOcupado] = useState(false);
  const [retorno, alterarRetorno] = useState<{ texto: string; erro: boolean } | null>(null);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (ocupado || (confirmacao && !window.confirm(confirmacao))) return;
    const formulario = evento.currentTarget;
    const dados: Record<string, FormDataEntryValue | number | boolean | string[]> =
      Object.fromEntries(new FormData(formulario));
    for (const campo of numeros) dados[campo] = Number(dados[campo]);
    for (const campo of camposBooleanos) dados[campo] = dados[campo] === "true";
    for (const campo of listas) dados[campo] = String(dados[campo] ?? "").split(/[,\n]/).map((v) => v.trim()).filter(Boolean);
    const grupo: Record<string, string> = {};
    if (agrupamento) {
      const prefixo = `${agrupamento}.`;
      for (const campo of Object.keys(dados).filter((chave) => chave.startsWith(prefixo))) {
        grupo[campo.slice(prefixo.length)] = String(dados[campo]).trim();
        delete dados[campo];
      }
    }
    alterarOcupado(true);
    alterarRetorno(null);
    try {
      const resposta = await fetch(destino, {
        method: metodo,
        headers: { "Content-Type": "application/json", "x-corz-csrf": csrf() },
        body: JSON.stringify(agrupamento ? { ...dados, [agrupamento]: grupo } : dados),
      });
      const corpo = await resposta.json().catch(() => null) as { erro?: string; aviso?: string } | null;
      if (!resposta.ok) throw new Error(corpo?.erro ?? "Não foi possível concluir a ação.");
      alterarRetorno({ erro: false, texto: corpo?.aviso ?? "Ação concluída." });
      if (limpar) {
        formulario.reset();
      } else if (exigirTotp) {
        const campoCodigo = formulario.elements.namedItem("codigo");
        if (campoCodigo instanceof HTMLInputElement) campoCodigo.value = "";
      }
      router.refresh();
    } catch (erro) {
      alterarRetorno({ erro: true, texto: erro instanceof Error ? erro.message : "Não foi possível concluir a ação." });
    } finally {
      alterarOcupado(false);
    }
  }

  return (
    <form onSubmit={enviar} aria-busy={ocupado} className="space-y-2">
      <fieldset disabled={ocupado} className="flex min-w-0 flex-wrap items-end gap-2">
        {filhos}
        {exigirTotp && (
          <label className="grid gap-1 text-sm">
            Código do autenticador (2FA)
            <input
              name="codigo"
              required
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              autoComplete="one-time-code"
              placeholder="000000"
              className="w-40 rounded-md border border-[#dadcec] bg-white px-3 py-2 font-mono text-sm"
            />
          </label>
        )}
        <button className="rounded-md bg-[#3f39bd] px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
          {ocupado ? "Aguarde…" : rotulo}
        </button>
      </fieldset>
      {retorno && <p role={retorno.erro ? "alert" : "status"} className="text-sm">{retorno.texto}</p>}
    </form>
  );
}
