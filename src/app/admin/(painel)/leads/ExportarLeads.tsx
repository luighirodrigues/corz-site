"use client";

import { useState, type FormEvent } from "react";
import { csrf } from "@/lib/cliente";

export default function ExportarLeads({ q, origem }: { q: string; origem: string }) {
  const [codigo, setCodigo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");

  async function exportar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    setErro("");
    try {
      const resposta = await fetch("/api/admin/leads/exportar", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-corz-csrf": csrf() },
        body: JSON.stringify({ q, origem, codigo }),
      });
      if (!resposta.ok) {
        const corpo = await resposta.json().catch(() => null) as { erro?: string } | null;
        throw new Error(corpo?.erro ?? "Não foi possível exportar os leads.");
      }
      const blob = await resposta.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "corz-leads.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setCodigo("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível exportar os leads.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={exportar} className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-sm">
        Código 2FA para exportar
        <input
          name="codigo"
          required
          inputMode="numeric"
          pattern="\d{6}"
          maxLength={6}
          autoComplete="one-time-code"
          placeholder="000000"
          value={codigo}
          onChange={(e) => setCodigo(e.target.value)}
          className="w-36 rounded-md border border-petroleo/20 bg-white px-3 py-2 font-mono text-sm"
        />
      </label>
      <button
        type="submit"
        disabled={ocupado}
        className="rounded-md border border-petroleo/20 bg-white px-4 py-2 text-sm disabled:opacity-60"
      >
        {ocupado ? "Exportando…" : "Exportar CSV"}
      </button>
      {erro && (
        <p role="alert" className="w-full text-sm text-negativo">
          {erro}
        </p>
      )}
    </form>
  );
}
