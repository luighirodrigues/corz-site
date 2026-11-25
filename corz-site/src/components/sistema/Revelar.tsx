import type { ReactNode, ElementType } from "react";

/**
 * Antes revelava cada bloco ao rolar. Fade em toda seção é um dos
 * gestos mais associados a página gerada, então o componente virou um
 * invólucro neutro: o conteúdo nasce visível e o movimento do site fica
 * concentrado em poucos pontos (entrada do herói, linha do tempo do
 * comparativo, estados de ponteiro).
 */
export default function Revelar({
  children,
  className,
  como: Como = "div",
}: {
  children: ReactNode;
  className?: string;
  atraso?: number;
  como?: ElementType;
  modo?: "subir" | "surgir" | "fio";
}) {
  return <Como className={className}>{children}</Como>;
}
