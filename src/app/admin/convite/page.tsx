import type { Metadata } from "next";
import AcessoPainel from "../login/AcessoPainel";
import FormularioAcesso from "../recuperar/FormularioAcesso";

export const metadata: Metadata = {
  title: "Aceitar convite",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function PaginaConvite() {
  return (
    <AcessoPainel
      titulo="Aceitar convite"
      descricao="Defina uma senha com pelo menos 12 caracteres para ativar sua conta. O link do convite é válido por 48 horas."
    >
      <FormularioAcesso modo="convite" />
    </AcessoPainel>
  );
}
