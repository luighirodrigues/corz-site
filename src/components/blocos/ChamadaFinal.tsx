import LuzMarca from "@/components/sistema/LuzMarca";
import Link from "next/link";
import Image from "next/image";
import { Destaque, Envelope, Rotulo } from "@/components/sistema/primitivos";
import Revelar from "@/components/sistema/Revelar";
import { site } from "@/conteudo/site";

export default function ChamadaFinal({
  rotulo = "Próximo passo",
  titulo,
  destaque,
  texto,
  botao = "Solicitar diagnóstico gratuito",
  href = "/contato",
}: {
  rotulo?: string;
  titulo: string;
  destaque?: string;
  texto: string;
  botao?: string;
  href?: string;
}) {
  return (
    <section className="sup-escura relative overflow-hidden gradiente-2 granulado junta-baixo text-branco tem-luz">
      <LuzMarca variante={2} foto />
      <div className="foto-marca" style={{ "--foco": "70% 40%" } as React.CSSProperties}>
        <Image src="/fotos/dupla-analise.webp" alt="" fill sizes="(min-width: 1024px) 90vw, 1px" />
      </div>
      <Envelope className="relative py-20 sm:py-28">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-end lg:gap-16">
          <div className="relative z-10 lg:col-span-6">
            <Revelar atraso={80}>
              <h2 className="max-w-[20ch] font-display text-[clamp(2rem,4.6vw,3.5rem)] font-bold leading-[1.12] tracking-[-0.02em]">
                {titulo}{" "}
                {destaque && <Destaque>{destaque}</Destaque>}
              </h2>
            </Revelar>
            <Revelar atraso={140}>
              <p className="mt-6 max-w-[52ch] text-[1.0625rem] leading-[1.62] text-branco/58">
                {texto}
              </p>
            </Revelar>
          </div>

          <Revelar atraso={200} className="relative z-10 lg:col-span-4 lg:col-start-1">
            <div className="flex flex-col gap-3">
              <Link
                href={href}
                data-cursor="acao"
                className="group inline-flex items-center justify-between gap-4 whitespace-nowrap rounded-[10px] bg-branco px-6 py-4.5 text-[0.9375rem] font-normal text-tinta-950 transition-colors duration-300 hover:bg-ciano tracking-[0.03em]"
              >
                {botao}
                <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1">
                  <path d="M2 8h11M9 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
                </svg>
              </Link>
              <a
                href={site.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-cursor="externo"
                /* `flex-wrap` em vez de um ponto de quebra fixo: os
                   dois pedaços ficam lado a lado quando há largura para
                   ambos inteiros e caem um sob o outro quando não há —
                   e isso vale para qualquer largura, não só para as que
                   alguém lembrou de testar. A coluna aqui é estreita
                   tanto no celular quanto em 1024px, onde a grade já
                   virou de quatro colunas e a janela ainda é curta.
                   Espremidos, o número quebrava no meio, e telefone
                   partido em duas linhas deixa de ser telefone. */
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[10px] border border-branco/22 px-6 py-4.5 text-[0.9375rem] font-normal text-branco transition-colors duration-300 hover:border-branco tracking-[0.03em]"
              >
                <span className="whitespace-nowrap">
                  Fale com a CORZ no WhatsApp
                </span>
                <span className="whitespace-nowrap text-[0.8125rem] font-medium text-branco/50">
                  {site.telefone}
                </span>
              </a>
            </div>
          </Revelar>
        </div>
      </Envelope>
    </section>
  );
}
