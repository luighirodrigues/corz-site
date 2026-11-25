import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";
import { classesDeFonte } from "@/lib/fontes";
import { medicao } from "@/lib/medicao";
import { site } from "@/conteudo/site";
import { validarHost } from "@/lib/dominios";
import { URL_BASE, NOME_DO_SITE, IMAGEM_CARTAO, abs } from "@/lib/seo";

export const viewport: Viewport = {
  themeColor: "#07062C",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const metadadosBase: Metadata = {
  metadataBase: new URL(URL_BASE),
  title: {
    /* É este texto que vira o link azul no resultado de busca da home,
       e o nome que o Google costuma adotar como nome do site. */
    default: NOME_DO_SITE,
    template: `%s | ${site.nome}`,
  },
  description: site.descricao,
  applicationName: site.nomeCompleto,
  authors: [{ name: site.nomeCompleto, url: URL_BASE }],
  creator: site.nomeCompleto,
  publisher: site.nomeCompleto,
  category: "technology",
  formatDetection: { telephone: true, address: true, email: true },
  /* Sem canonical aqui: cada página declara o próprio em `metadados()`.
     Um canonical herdado do layout faria a página 404 (e qualquer rota
     esquecida) apontar para a home. O feed do blog é anunciado em todas
     as páginas, para leitores de RSS o encontrarem a partir de qualquer
     endereço. */
  alternates: {
    types: { "application/rss+xml": [{ url: abs("/blog/rss.xml"), title: "Blog da CORZ" }] },
  },
  icons: {
    /* Isotipo branco sobre o azul-noite da marca, legível em aba clara
       e escura. O .ico traz 16, 32 e 48 px. */
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48" },
      { url: "/favicon-32.png", type: "image/png", sizes: "32x32" },
      { url: "/icone-192.png", type: "image/png", sizes: "192x192" },
      { url: "/icone-512.png", type: "image/png", sizes: "512x512" },
    ],
    apple: "/apple-touch-icon.png",
  },
  manifest: "/site.webmanifest",
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: NOME_DO_SITE,
    title: NOME_DO_SITE,
    description: site.descricao,
    url: URL_BASE,
    images: [
      {
        url: IMAGEM_CARTAO,
        width: 1200,
        height: 630,
        alt: `${site.nomeCompleto}: ${site.assinatura}`,
        type: "image/jpeg",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: NOME_DO_SITE,
    description: site.descricao,
    images: [IMAGEM_CARTAO],
  },
  /* Verificação do Search Console por meta tag. Sai do HTML quando a
     variável não existe, então nada de tag vazia no ar. O método por
     registro DNS dispensa isto e é preferível quando dá para usar. */
  ...(medicao.googleSearchConsole
    ? { verification: { google: medicao.googleSearchConsole } }
    : {}),
};

export async function generateMetadata(): Promise<Metadata> {
  const host = validarHost((await headers()).get("host"));
  return {
    ...metadadosBase,
    robots: host?.indexavel
      ? {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            "max-image-preview": "large",
            "max-snippet": -1,
            "max-video-preview": -1,
          },
        }
      : { index: false, follow: false, nocache: true },
  };
}

export default async function LayoutRaiz({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="pt-BR" className={classesDeFonte} suppressHydrationWarning>
      <head>
        {/*
          Interruptor da animação de entrada.

          O conteúdo nasce visível no HTML. Só depois que este script
          roda é que o CSS passa a poder escondê-lo para animar, e ele
          roda antes da primeira pintura, então não há piscada.

          A inversão é deliberada e não é preciosismo. Antes, o HTML
          nascia escondido e dependia de o JavaScript da página revelar.
          Qualquer coisa que impedisse esse JavaScript de rodar — um
          chunk defasado depois de uma publicação, um erro de hidratação,
          uma extensão do navegador — entregava uma página em branco.
          Agora a pior falha possível devolve o site sem animação, que é
          um site que funciona.

          O vigia fecha a última brecha: se a hidratação não acontecer em
          3 segundos, o interruptor é desligado e tudo reaparece.
        */}
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html:
              'try{var r=document.documentElement;r.dataset.anima="sim";' +
              'setTimeout(function(){if(r.dataset.hidratado!=="sim")' +
              'delete r.dataset.anima},3000)}catch(e){}',
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
