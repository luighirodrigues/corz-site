import type { Metadata } from "next";
import AcessoPainel from "../login/AcessoPainel";
import FormularioAcesso from "./FormularioAcesso";

export const metadata: Metadata = {
  title: "Recuperar senha",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function PaginaRecuperar({
  searchParams,
}: {
  searchParams: Promise<{ modo?: string | string[] }>;
}) {
  const redefinir = (await searchParams).modo === "redefinir";
  return (
    <AcessoPainel
      titulo={redefinir ? "Redefinir senha" : "Recuperar senha"}
      descricao={redefinir
        ? "Defina uma senha com pelo menos 12 caracteres. O link de redefinição é válido por 30 minutos."
        : "Informe seu e-mail do painel para solicitar um link de redefinição."}
    >
      <FormularioAcesso key={redefinir ? "redefinir" : "solicitar"} modo={redefinir ? "redefinir" : "solicitar"} />
    </AcessoPainel>
  );
}
