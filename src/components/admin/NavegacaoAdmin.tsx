"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { clsx } from "clsx";
import Logo from "@/components/marca/Logo";
import { CARGO_NOMES, temPermissao, type Cargo, type Permissao } from "@/lib/admin/permissoes";
import { csrf } from "@/lib/cliente";

const ITENS: { href: string; rotulo: string; permissao?: Permissao }[] = [
  { href: "/admin", rotulo: "Início" },
  { href: "/admin/chamados", rotulo: "Chamados", permissao: "chamados:ver" },
  { href: "/admin/leads", rotulo: "Leads", permissao: "leads:ver" },
  { href: "/admin/curriculos", rotulo: "Currículos", permissao: "curriculos:ver" },
  { href: "/admin/artigos", rotulo: "Blog", permissao: "blog:editar" },
  { href: "/admin/materiais", rotulo: "Materiais", permissao: "materiais:gerenciar" },
  { href: "/admin/bio", rotulo: "Link da bio", permissao: "bio:editar" },
  { href: "/admin/cartoes", rotulo: "Cartões digitais", permissao: "cartoes:gerenciar" },
  { href: "/admin/usuarios", rotulo: "Usuários", permissao: "usuarios:gerenciar" },
  { href: "/admin/cargos", rotulo: "Cargos e permissões", permissao: "usuarios:gerenciar" },
  { href: "/admin/integracoes", rotulo: "Integrações", permissao: "integracoes:gerenciar" },
  { href: "/admin/seguranca", rotulo: "Segurança e auditoria", permissao: "seguranca:gerenciar" },
];

export default function NavegacaoAdmin({ nome, cargo }: { nome: string; cargo: Cargo }) {
  const caminho = usePathname();
  const router = useRouter();
  const [aberto, alterarAberto] = useState(false);
  const [saindo, alterarSaindo] = useState(false);
  const [erro, alterarErro] = useState("");

  async function sair() {
    alterarSaindo(true);
    alterarErro("");
    try {
      const resposta = await fetch("/api/admin/sessao", {
        method: "DELETE",
        headers: { "x-corz-csrf": csrf() },
      });
      if (!resposta.ok && resposta.status !== 401) throw new Error();
      router.replace("/admin/login");
      router.refresh();
    } catch {
      alterarErro("Não foi possível encerrar a sessão.");
      alterarSaindo(false);
    }
  }

  return (
    <aside className="bg-[#07062c] px-4 py-4 text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-62 lg:shrink-0 lg:flex-col lg:overflow-y-auto lg:py-6">
      <div className="flex items-center justify-between gap-4 px-2">
        <Link href="/admin" className="flex items-center gap-3" aria-label="Início do painel CORZ">
          <Logo variante="branco" className="h-6 w-auto" />
          <span className="border-l border-white/20 pl-3 text-sm text-[#b6b8d9]">Painel</span>
        </Link>
        <button
          type="button"
          aria-expanded={aberto}
          aria-controls="menu-admin"
          className="rounded-md border border-white/20 px-3 py-1.5 text-sm lg:hidden"
          onClick={() => alterarAberto(!aberto)}
        >
          Menu
        </button>
      </div>
      <div id="menu-admin" className={clsx("flex-1 flex-col pt-5 lg:flex", aberto ? "flex" : "hidden")}>
        <nav aria-label="Painel" className="grid gap-1">
          {ITENS.filter(({ permissao }) => !permissao || temPermissao(cargo, permissao)).map(({ href, rotulo }) => {
            const ativo = caminho === href || (href !== "/admin" && caminho.startsWith(`${href}/`));
            return (
              <Link
                key={href}
                href={href}
                onClick={() => alterarAberto(false)}
                aria-current={ativo ? "page" : undefined}
                className={clsx(
                  "rounded-md px-3 py-2.5 text-sm font-medium transition-colors",
                  ativo ? "bg-[#3f39bd] text-white" : "text-[#cfceed] hover:bg-white/10 hover:text-white",
                )}
              >
                {rotulo}
              </Link>
            );
          })}
        </nav>
        <div className="mt-6 border-t border-white/15 px-2 pt-4 lg:mt-auto">
          <p className="break-words text-sm font-semibold">{nome}</p>
          <p className="text-xs text-[#b6b8d9]">{CARGO_NOMES[cargo]}</p>
          <button
            type="button"
            disabled={saindo}
            onClick={sair}
            className="mt-3 rounded-md border border-white/20 px-3 py-1.5 text-sm hover:bg-white/10 disabled:opacity-60"
          >
            Sair
          </button>
          {erro && <p role="alert" className="mt-2 text-sm">{erro}</p>}
        </div>
      </div>
    </aside>
  );
}
