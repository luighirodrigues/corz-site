import type { MetadataRoute } from "next";
import { abs, URL_BASE, INDEXAVEL } from "@/lib/seo";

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
 * O painel (/admin) e os materiais (/materiais/) ficam fora da busca por
 * `noindex`, e não por bloqueio aqui. Parece o contrário do intuitivo,
 * mas é a regra do próprio Google: endereço bloqueado no robots.txt não
 * é visitado, então o buscador nunca lê o `noindex` e pode listar o
 * endereço mesmo assim se alguém linkar para ele. Liberado o acesso, ele
 * lê o aviso e tira a página do índice. O `noindex` vem em três lugares:
 * cabeçalho X-Robots-Tag (proxy.ts e next.config.ts), meta tag do layout
 * do painel e meta tag da tela de login.
 */
export default function robots(): MetadataRoute.Robots {
  if (!INDEXAVEL) {
    return {
      rules: [{ userAgent: "*", disallow: "/" }],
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
    sitemap: abs("/sitemap.xml"),
    host: URL_BASE,
  };
}
