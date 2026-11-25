import Image from "next/image";
import horizontalBranco from "../../../public/marca/corz-horizontal-branco.svg";
import horizontalCor from "../../../public/marca/corz-horizontal-cor.svg";
import isotipoBranco from "../../../public/marca/corz-isotipo-branco.svg";
import isotipoCor from "../../../public/marca/corz-isotipo-cor.svg";

/**
 * Marca CORZ, com os SVGs oficiais da pasta da identidade, sem
 * recolorir: branca sobre fundo escuro, colorida sobre fundo claro.
 * Altura mínima do logo horizontal em tela: 24 px.
 */
export default function Logo({
  className = "h-7",
  titulo = "CORZ",
  prioridade = true,
  variante = "branco",
}: {
  className?: string;
  titulo?: string;
  prioridade?: boolean;
  variante?: "branco" | "cor";
}) {
  return (
    <Image
      src={variante === "cor" ? horizontalCor : horizontalBranco}
      alt={titulo}
      className={`w-auto ${className}`}
      priority={prioridade}
      unoptimized
    />
  );
}

/** Só o isotipo: favicon, avatar, selo do painel. */
export function Simbolo({
  variante = "cor",
  className,
}: {
  variante?: "cor" | "branco" | "escuro";
  className?: string;
}) {
  return (
    <Image
      src={variante === "branco" ? isotipoBranco : isotipoCor}
      alt=""
      aria-hidden
      className={`w-auto ${className ?? ""}`}
      unoptimized
    />
  );
}
