import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { sessaoAtual, sessaoPendente } from "@/lib/auth";
import FormularioLogin from "./FormularioLogin";
import AcessoPainel from "./AcessoPainel";

export const metadata: Metadata = {
  title: "Entrar no painel",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function PaginaLogin({
  searchParams,
}: {
  searchParams: Promise<{ proximo?: string | string[] }>;
}) {
  const sessao = await sessaoAtual();
  const { proximo } = await searchParams;

  const destino = typeof proximo === "string" && (/^\/admin(?:\/(?!\/)|$)/).test(proximo) && !proximo.includes("\\")
    ? proximo
    : "/admin";
  if (sessao) redirect(destino);
  const pendente = await sessaoPendente();

  return (
    <AcessoPainel
      titulo="Painel CORZ"
      descricao="Acesso restrito à equipe da CORZ. Todas as ações realizadas aqui são registradas em trilha de auditoria."
    >
      <FormularioLogin proximo={destino} inicial={pendente ? pendente.configurar2fa ? "configurar" : "codigo" : "senha"} />
    </AcessoPainel>
  );
}
