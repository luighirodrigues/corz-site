"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { csrf } from "@/lib/cliente";

export function AtualizarHistorico() {
  const router = useRouter();
  return <button type="button" onClick={() => router.refresh()} className="text-sm font-medium text-[#3f39bd]">Atualizar histórico</button>;
}

export function FormularioResposta({ destino }: { destino: string }) {
  const router = useRouter();
  const ultimoEnvio = useRef<{ mensagem: string; chave: string } | null>(null);
  const enviando = useRef(false);
  const [ocupado, setOcupado] = useState(false);
  const [retorno, setRetorno] = useState<{ texto: string; erro: boolean } | null>(null);

  async function responder(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando.current) return;
    const formulario = evento.currentTarget;
    const mensagem = String(new FormData(formulario).get("mensagem") ?? "").trim();
    enviando.current = true;
    setOcupado(true);
    setRetorno(null);
    try {
      if (ultimoEnvio.current?.mensagem !== mensagem) ultimoEnvio.current = { mensagem, chave: crypto.randomUUID() };
      const resposta = await fetch(destino, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-corz-csrf": csrf() },
        body: JSON.stringify({ mensagem, chaveEnvio: ultimoEnvio.current.chave }),
      });
      const json = await resposta.json().catch(() => null) as { erro?: string; aviso?: string } | null;
      if (!resposta.ok) throw new Error(json?.erro ?? "Não foi possível confirmar a resposta.");
      ultimoEnvio.current = null;
      formulario.reset();
      setRetorno({ texto: json?.aviso ?? "Resposta registrada.", erro: false });
      router.refresh();
    } catch (erro) {
      setRetorno({ texto: erro instanceof Error ? erro.message : "Não foi possível confirmar a resposta.", erro: true });
    } finally {
      enviando.current = false;
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={responder} aria-busy={ocupado} className="space-y-3">
      <label className="grid gap-2 text-sm font-medium">Resposta ao cliente
        <textarea name="mensagem" required maxLength={4000} rows={5} readOnly={ocupado} className="rounded-md border border-petroleo/25 p-3 font-normal" />
      </label>
      <button disabled={ocupado} className="rounded-md bg-[#3f39bd] px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
        {ocupado ? "Registrando…" : "Enviar resposta"}
      </button>
      {retorno && <p role={retorno.erro ? "alert" : "status"} className="text-sm">{retorno.texto}</p>}
    </form>
  );
}
