import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { sessaoAtual } from "@/lib/auth";
import NavegacaoAdmin from "@/components/admin/NavegacaoAdmin";

export const metadata: Metadata = {
  title: { default: "Painel", template: "%s · Painel CORZ" },
  robots: { index: false, follow: false, nocache: true },
};

export const dynamic = "force-dynamic";

export default async function LayoutPainel({
  children,
}: {
  children: React.ReactNode;
}) {
  const sessao = await sessaoAtual();
  if (!sessao) redirect("/admin/login");

  return (
    <div className="min-h-dvh bg-[#f5f6fb] lg:flex">
      <NavegacaoAdmin nome={sessao.nome} cargo={sessao.cargo} />
      <main className="w-full min-w-0 max-w-[85rem] px-5 py-8 sm:px-8">
        {children}
      </main>
    </div>
  );
}
