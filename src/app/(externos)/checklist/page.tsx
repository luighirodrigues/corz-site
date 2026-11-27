/* eslint-disable @next/next/no-img-element -- O tamanho e o tratamento das imagens seguem a landing de referência. */
import type { Metadata } from "next";
import Destaque from "@/components/sistema/Destaque";
import LuzMarca from "@/components/sistema/LuzMarca";
import { origemOficial } from "@/lib/dominios";
import { FormularioChecklist } from "./formulario";
import { IconeDownload } from "./icone-download";
import "./landing.css";

const url = `${origemOficial("landing")}/`;
const titulo = "Checklist de cibersegurança CORZ para empresas (PDF gratuito)";
const descricao = "Receba o checklist de cibersegurança CORZ para sua empresa e avalie as sete áreas que mantêm a sua operação de pé.";
const descricaoCompartilhamento = "Avalie as sete áreas que mantêm a operação da sua empresa de pé.";
const imagem = new URL("/lp/compartilhar.jpg", url).href;

export const metadata: Metadata = {
  title: { absolute: titulo },
  description: descricao,
  alternates: { canonical: url },
  icons: {
    icon: [
      { url: "/lp/favicon.ico", sizes: "16x16 32x32 48x48" },
      { url: "/lp/favicon.svg", type: "image/svg+xml" },
      { url: "/lp/favicon-32.png", type: "image/png", sizes: "32x32" },
    ],
    apple: "/lp/apple-touch-icon.png",
  },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "CORZ Tecnologia",
    title: titulo,
    description: descricaoCompartilhamento,
    url,
    images: [{ url: imagem, width: 1200, height: 630, alt: "Páginas do checklist de cibersegurança CORZ em PDF", type: "image/jpeg" }],
  },
  twitter: {
    card: "summary_large_image",
    title: titulo,
    description: descricaoCompartilhamento,
    images: [imagem],
  },
};

const dadosEstruturados = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebPage", "@id": `${url}#pagina`, url, name: "Checklist de cibersegurança CORZ para empresas", inLanguage: "pt-BR", publisher: { "@id": "https://corz.com.br/#organizacao" } },
    { "@type": "DigitalDocument", name: "Checklist de cibersegurança CORZ para empresas", encodingFormat: "application/pdf", inLanguage: "pt-BR", isAccessibleForFree: true, image: new URL("/lp/capa-checklist.jpg", url).href, publisher: { "@id": "https://corz.com.br/#organizacao" } },
    { "@type": "Organization", "@id": "https://corz.com.br/#organizacao", name: "CORZ Tecnologia", url: "https://corz.com.br" },
  ],
};

const clientes = [
  ["lifemed", "Lifemed"], ["ucpel", "UCPel"], ["termolar", "Termolar"], ["contato-seguro", "Contato Seguro"],
  ["nicolini", "Nicolini Supermercados"], ["peruzzo", "Peruzzo"], ["rede-vivo", "Rede Vivo"], ["urcamp", "Urcamp"],
];

const areas = [
  [4, "Cibersegurança", "Firewall, antivírus, MFA, backup e treinamento da equipe contra phishing."],
  [3, "Gestão de dados", "Plano de recuperação, criptografia e uso da nuvem."],
  [4, "Rede e infraestrutura", "Monitoramento 24 horas, Wi-Fi separado e equipamentos em dia."],
  [3, "Suporte de TI", "Tempo de resolução, suporte especializado e manutenção preventiva."],
  [3, "Conformidade e regulamentação", "Normas do setor, LGPD e auditorias de risco."],
  [3, "Ferramentas de produtividade", "Colaboração, trabalho remoto seguro e licenças em dia."],
  [3, "Preparação para o futuro", "Orçamento de TI, revisão de estratégia, IA e automação."],
];

function ChamadaDownload({ clara = false, pequena = false }: { clara?: boolean; pequena?: boolean }) {
  return (
    <a className={`botao${clara ? " botao-claro" : ""}${pequena ? " botao-pequeno" : ""}`} href="#download">
      {!pequena && <IconeDownload />}
      <span>Receba o checklist</span>
    </a>
  );
}

export default function PaginaChecklist() {
  return (
    <div className="corz-landing">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(dadosEstruturados) }} />
      <header className="topo">
        <div className="envelope topo-barra">
          <a href="https://corz.com.br" aria-label="CORZ Tecnologia">
            <img src="/lp/corz-horizontal-branco.svg" alt="CORZ" width={104} height={26} />
          </a>
          <ChamadaDownload clara pequena />
        </div>
      </header>

      <main>
        <section className="hero escuro">
          <LuzMarca />
          <div className="foto-marca" aria-hidden="true">
            <img src="/lp/fotos/teclado-seguranca.webp" alt="" width={1800} height={1009} fetchPriority="high" />
          </div>
          <div className="envelope">
            <h1>Receba o checklist de <Destaque>cibersegurança CORZ</Destaque> para sua empresa.</h1>
            <p className="hero-sub">Um ataque, um vazamento de dados ou um backup que não volta param a empresa do mesmo jeito. Avalie as sete áreas que decidem se a sua operação continua de pé.</p>
            <div className="acoes"><ChamadaDownload clara /></div>
          </div>
        </section>

        <section className="claro secao">
          <div className="envelope">
            <div className="duas">
              <h2 className="titulo-secao">Quem assina este checklist cuida da segurança de grandes redes do Sul</h2>
              <img className="foto" src="/lp/fotos/noc-sala-servidores.webp" width={2400} height={1600} alt="Analista da CORZ acompanhando servidores no centro de operações" loading="lazy" />
            </div>
            <dl className="numeros">
              <div><dt>de operação contínua, desde 2012 em Pelotas/RS</dt><dd><span data-anos-desde="2012">{new Date().getFullYear() - 2012}</span> anos</dd></div>
              <div><dt>de disponibilidade média nas redes que gerenciamos</dt><dd>99,7%</dd></div>
              <div><dt>de tempo médio até a primeira resposta</dt><dd>3 min</dd></div>
              <div><dt>em faturamento de clientes sob a cibersegurança da CORZ</dt><dd>+R$ 4 bi</dd></div>
            </dl>
            <ul className="clientes" aria-label="Empresas atendidas pela CORZ">
              {clientes.map(([arquivo, nome]) => (
                <li key={arquivo}><img src={`/lp/clientes/${arquivo}.png`} alt={nome} width={480} height={200} loading="lazy" /></li>
              ))}
            </ul>
            <div className="acoes"><ChamadaDownload /></div>
          </div>
        </section>

        <section className="papel secao">
          <div className="envelope duas">
            <div>
              <h2 className="titulo-secao">Para quem responde pela tecnologia da empresa</h2>
              <img className="foto foto-baixa" src="/lp/fotos/reuniao-diretoria.webp" width={1800} height={1108} alt="Diretores analisando relatório em reunião" loading="lazy" />
            </div>
            <div>
              <ul className="publico">
                <li><b>Empresas com várias unidades.</b> Lojas, filiais, centros de distribuição e fábricas, onde uma parada em um ponto afeta a rede inteira.</li>
                <li><b>Diretores e sócios.</b> Quem precisa saber o risco real da operação antes de decidir onde investir.</li>
                <li><b>Gestores de TI.</b> Quem quer uma base objetiva para levar à diretoria e priorizar o orçamento.</li>
                <li><b>Empresas em revisão de contratos.</b> Quem vai renovar link, suporte ou segurança e quer um padrão para comparar fornecedores.</li>
              </ul>
              <div className="acoes"><ChamadaDownload /></div>
            </div>
          </div>
        </section>

        <section className="claro secao">
          <div className="envelope">
            <div className="duas">
              <h2 className="titulo-secao">O que o checklist avalia</h2>
              <img className="capa" src="/lp/capa-checklist.jpg" width={1200} height={675} alt="As duas páginas do checklist de cibersegurança CORZ" loading="lazy" />
            </div>
            <ol className="areas">
              {areas.map(([itens, nome, texto]) => (
                <li key={nome}>
                  <span className="n">{itens} itens</span>
                  <h3>{nome}</h3>
                  <p>{texto}</p>
                </li>
              ))}
              <li className="area-final">
                <h3>Régua de pontuação para ler o resultado da sua empresa.</h3>
                <ChamadaDownload clara />
              </li>
            </ol>
          </div>
        </section>

        <section className="escuro secao" id="download">
          <LuzMarca />
          <div className="foto-marca foto-esquerda" aria-hidden="true">
            <img src="/lp/fotos/dupla-analise.webp" alt="" width={1800} height={1200} loading="lazy" />
          </div>
          <div className="envelope download-grade">
            <div>
              <h2 className="titulo-final" id="form-titulo">Receba o checklist de cibersegurança CORZ para sua empresa.</h2>
              <p className="texto-final">Seus dados ficam com a CORZ e não são compartilhados com terceiros.</p>
            </div>
            <FormularioChecklist />
          </div>
        </section>
      </main>

      <footer className="rodape">
        <div className="envelope rodape-grade">
          <img src="/lp/corz-horizontal-branco.svg" alt="CORZ" width={88} height={22} />
          <p>CORZ Tecnologia · Pelotas/RS · <a href="mailto:contato@corz.com.br">contato@corz.com.br</a> · <a href="tel:+555330272698">(53) 3027-2698</a></p>
          <p><a href="https://corz.com.br">corz.com.br</a> · <a href="https://corz.com.br/legal/privacidade">Privacidade e LGPD</a></p>
        </div>
      </footer>
    </div>
  );
}
