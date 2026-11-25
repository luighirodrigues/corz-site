import LuzMarca from "@/components/sistema/LuzMarca";
import Link from "next/link";
import { Destaque, Envelope, Rotulo } from "@/components/sistema/primitivos";
import Image from "next/image";
import Revelar from "@/components/sistema/Revelar";
import { provasDeAgora } from "@/conteudo/site";
import NumeroQueSobe from "@/components/sistema/NumeroQueSobe";

export default function Heroi() {
  return (
    <section className="sup-escura gradiente-3 granulado relative overflow-hidden text-branco tem-luz">
      <LuzMarca variante={3} foto />
      {/* Fundo: colunas de apoio e dois florescimentos discretos. A luz
          forte do herói não mora aqui: ela sai do próprio símbolo, e é
          por isso que estes dois ficam de propósito no registro baixo. */}
      <div className="foto-marca foto-marca--suave" style={{ "--foco": "70% 30%" } as React.CSSProperties}>
        <Image src="/fotos/noc-sala-servidores.webp" alt="" fill priority sizes="(min-width: 1024px) 90vw, 1px" />
      </div>

      <Envelope className="relative pb-20 pt-[calc(var(--altura-cabecalho)+4.5rem)] sm:pb-28 sm:pt-[calc(var(--altura-cabecalho)+7rem)]">
        {/* Uma grade de duas linhas, e não uma coluna de texto ao lado
            de uma coluna de imagem.

            É o que permite o símbolo entrar no meio do texto no celular
            — entre o parágrafo e os botões — e continuar sendo a coluna
            da direita no desktop. Argumento e símbolo pertencem a
            células diferentes, então nenhuma ordem de DOM resolveria
            isso sozinha: quem decide é a posição na grade.

            `gap-y-0` no desktop de propósito. O espaçamento vertical
            entre o parágrafo e os botões continua vindo do `mt-9` de
            sempre, e não de um vão de grade, para as duas linhas
            empilharem exatamente como empilhavam quando eram um bloco
            só. */}
        <div className="grid gap-0 lg:grid-cols-12 lg:gap-x-8 lg:gap-y-0">
          {/* Rótulo, título e parágrafo.
              `relative z-10` para o texto ficar por cima: os halos do
              símbolo são absolutos e, sem isso, pintariam sobre as
              letras em vez de passar por trás delas. */}
          <div className="relative z-10 lg:col-span-11 lg:col-start-1 lg:row-start-1 lg:self-end">

            <Revelar atraso={80}>
              <h1 className="max-w-[18ch] font-display text-[clamp(2.25rem,5vw,4.75rem)] font-bold leading-[1.1] tracking-[-0.02em] lg:max-w-none">
                Continuidade operacional unificada em um{" "}
                <Destaque>único parceiro.</Destaque>
              </h1>
            </Revelar>

            <Revelar atraso={160}>
              <p className="mt-7 max-w-[60ch] text-[1.0625rem] leading-[1.62] text-branco/75 sm:text-[1.1875rem]">
                A CORZ mantém no ar a operação de empresas com múltiplas
                unidades. Conectividade e redes, cloud e datacenter, TI e
                produtividade e cibersegurança, monitorados 24 horas por dia, para
                que a falha seja resolvida antes de virar prejuízo.
              </p>
            </Revelar>

          </div>

          {/* O símbolo.
              No celular ele entra aqui, entre o parágrafo e os botões, e
              menor: metade da largura da tela em vez da largura toda. É
              a posição em que ele respira sem empurrar a chamada para
              fora da primeira dobra — antes ficava depois de tudo, e
              quem rolava até ele já tinha passado pelos botões.
              No desktop volta a ser a coluna da direita, em tamanho
              cheio, ocupando as duas linhas. */}

          {/* Botões e a linha de setores */}
          <div className="relative z-10 lg:col-span-11 lg:col-start-1 lg:row-start-2 lg:self-start">
            <Revelar atraso={240}>
              <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link
                  href="/contato"
                  data-cursor="acao"
                  className="group inline-flex items-center justify-center gap-2.5 whitespace-nowrap rounded-[10px] bg-[#3F39BD] px-7 py-4 text-[0.9375rem] font-normal text-branco transition-colors duration-300 hover:bg-[#322DA0] tracking-[0.03em]"
                >
                  Receber diagnóstico de continuidade
                  <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1">
                    <path d="M2 8h11M9 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
                  </svg>
                </Link>
                <Link
                  href="/solucoes"
                  data-cursor="acao"
                  className="inline-flex items-center justify-center whitespace-nowrap rounded-[10px] border border-branco/22 px-7 py-4 text-[0.9375rem] font-normal text-branco transition-colors duration-300 hover:border-branco hover:bg-branco hover:text-tinta-900 tracking-[0.03em]"
                >
                  Ver como operamos
                </Link>
              </div>
            </Revelar>
          </div>
        </div>
      </Envelope>

      {/* Faixa de provas */}
      <div className="relative border-t border-branco/10">
        <Envelope>
          <dl className="grid grid-cols-2 divide-branco/10 lg:grid-cols-4 lg:divide-x">
            {provasDeAgora().map((prova, i) => (
              <Revelar
                key={prova.rotulo}
                atraso={i * 70}
                className="border-b border-branco/10 px-1 py-7 lg:border-b-0 lg:px-8 lg:first:pl-0"
              >
                <dt className="sr-only">{prova.rotulo}</dt>
                <dd>
                  <span className="whitespace-nowrap font-wide text-[clamp(2rem,2.8vw,2.5rem)] font-bold leading-none tracking-[-0.02em] text-branco tabular-nums">
                    {"prefixo" in prova ? prova.prefixo : ""}
                    <NumeroQueSobe valor={prova.valor} />
                    <span className="text-ciano">{prova.sufixo}</span>
                  </span>
                  <span className="mt-2.5 block text-[0.8125rem] leading-snug text-branco/55">
                    {prova.rotulo}
                  </span>
                  <span className="mt-1 block text-[0.75rem] leading-snug text-branco/35">
                    {prova.detalhe}
                  </span>
                </dd>
              </Revelar>
            ))}
          </dl>
        </Envelope>
      </div>
    </section>
  );
}
