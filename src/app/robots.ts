import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { validarHost } from "@/lib/dominios";

export const dynamic = "force-dynamic";

/**
 * robots.txt
 *
 * Fora do domínio canônico — homologação, prévia, IP cru — o arquivo
 * bloqueia tudo. É a primeira linha de defesa contra um ambiente de
 * teste virar uma cópia indexada do site.
 *
 * No domínio real, a postura é o oposto, e também deliberada: a CORZ
 * *quer* ser citada por assistentes de IA. Ser encontrada quando um
 * diretor pergunta ao ChatGPT "como reduzir parada de loja" vale mais do
 * que proteger texto institucional que já é público. Por isso GPTBot,
 * ClaudeBot, PerplexityBot e afins são liberados explicitamente — e o
 * /llms.txt existe para dar a eles um resumo estruturado.
 */
/*
 * O painel e os downloads individuais ficam fora da busca pelo
 * cabeçalho `noindex`. O catálogo público pode ser indexado.
 * Permitir a leitura do cabeçalho parece o contrário do intuitivo,
 * mas é a regra do próprio Google: endereço bloqueado no robots.txt não
 * é visitado, então o buscador nunca lê o `noindex` e pode listar o
 * endereço mesmo assim se alguém linkar para ele. Liberado o acesso, ele
 * lê o aviso e tira a página do índice. O `noindex` vem em três lugares:
 * cabeçalho X-Robots-Tag (proxy.ts), meta tag do layout
 * do painel e meta tag da tela de login.
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const host = validarHost((await headers()).get("host"));
  if (!host?.indexavel) {
    return {
      rules: [{ userAgent: "*", disallow: "/" }],
    };
  }

  if (host.dominio === "landing") {
    return {
      rules: [{ userAgent: "*", allow: "/", disallow: ["/api/"] }],
      sitemap: `${host.origem}/sitemap.xml`,
      host: host.origem,
    };
  }

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/"],
      },
      {
        userAgent: [
          "GPTBot",
          "OAI-SearchBot",
          "ChatGPT-User",
          "ClaudeBot",
          "Claude-User",
          "anthropic-ai",
          "PerplexityBot",
          "Perplexity-User",
          "Google-Extended",
          "Applebot-Extended",
          "CCBot",
        ],
        allow: "/",
        disallow: ["/api/"],
      },
    ],
    sitemap: `${host.origem}/sitemap.xml`,
    host: host.origem,
  };
}
