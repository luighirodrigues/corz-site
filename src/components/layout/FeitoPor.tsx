import Image from "next/image";
import mancheSelo from "../../../public/marca/manche-selo.svg";

/**
 * Assinatura de quem fez.
 *
 * Fica numa faixa própria abaixo do rodapé, separada por um fio: é
 * crédito de autoria, não item de navegação da CORZ, e misturar as duas
 * coisas confunde as duas.
 *
 * A palavra "Manche" é a própria marca, então o texto acessível vem do
 * `alt` da imagem. Para quem usa leitor de tela, o link inteiro é lido
 * como "Feito por Manche", que é exatamente o que está escrito.
 *
 * `rel="noopener"` porque abre em nova aba, e sem `nofollow` de
 * propósito: é um crédito legítimo entre duas empresas reais.
 */
export default function FeitoPor() {
  return (
    /* Acima da bruma inferior (z-80). Esta é a única faixa do site que
       fica permanentemente dentro dela, e desfocar justamente o crédito
       de autoria seria o contrário do que ele existe para fazer. */
    <div className="sup-escura relative z-[81] border-t border-branco/10 bg-tinta-950">
      <div className="mx-auto flex w-full max-w-[84rem] items-center justify-center px-5 py-7 sm:px-8">
        <a
          href="https://manche.ac"
          target="_blank"
          rel="noopener"
          data-cursor="externo"
          className="group inline-flex items-center gap-2.5 text-[0.75rem] font-semibold sm:gap-[1.125rem] sm:text-[1.125rem] uppercase tracking-[0.16em] text-branco/55 transition-colors duration-300 hover:text-branco/85"
        >
          <span>Feito por</span>
          <Image
            src={mancheSelo}
            alt="Manche"
            unoptimized
            className="h-auto w-[132px] transition-transform sm:w-[196px] sm:min-w-[196px] duration-300 ease-[var(--ease-corz)] group-hover:-translate-y-0.5 group-hover:-rotate-1"
          />
        </a>
      </div>
    </div>
  );
}
