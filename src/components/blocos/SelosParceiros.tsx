import Image from "next/image";
import { Envelope } from "@/components/sistema/primitivos";

/**
 * Selos de parceria (Fortinet, Acronis e Microsoft), como recebidos
 * dos fabricantes, sem recolorir. Faixa escura porque os selos da
 * Fortinet e da Acronis são em branco.
 */
const SELOS = [
  { nome: "Fortinet Authorized Partner", arquivo: "/parceiros/fortinet.svg", largura: 206, altura: 66 },
  { nome: "Acronis Authorized Partner", arquivo: "/parceiros/acronis.svg", largura: 332, altura: 58 },
  { nome: "Microsoft Partner", arquivo: "/parceiros/microsoft.png", largura: 793, altura: 205 },
];

export default function SelosParceiros({ titulo = "Parceiros de tecnologia" }: { titulo?: string }) {
  return (
    <section className="sup-escura border-t border-branco/10 bg-tinta-950 py-16 text-branco sm:py-20">
      <Envelope>
        <div className="grid gap-10 lg:grid-cols-12 lg:items-center lg:gap-16">
          <div className="lg:col-span-4">
            <h2 className="font-display text-[clamp(1.5rem,2.6vw,2rem)] font-bold leading-[1.12] tracking-[-0.02em]">
              {titulo}
            </h2>
            <p className="mt-4 max-w-[38ch] text-[1rem] leading-relaxed text-branco/70">
              Equipe certificada nas tecnologias dos fabricantes parceiros, em
              campo e no atendimento remoto.
            </p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-3 lg:col-span-8">
            {SELOS.map((s) => (
              <li
                key={s.nome}
                className="flex h-28 items-center justify-center rounded-[12px] border border-branco/12 bg-branco/[0.04] px-8"
              >
                <Image
                  src={s.arquivo}
                  alt={s.nome}
                  width={s.largura}
                  height={s.altura}
                  unoptimized
                  className="h-auto max-h-12 w-auto max-w-full"
                />
              </li>
            ))}
          </ul>
        </div>
      </Envelope>
    </section>
  );
}
