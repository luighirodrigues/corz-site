import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /**
   * Empacota o servidor com apenas as dependências que ele realmente usa.
   * A imagem final fica em torno de 200 MB em vez de 1 GB — importante em
   * VPS de entrada, onde disco e memória são o recurso escasso.
   */
  output: "standalone",
  serverExternalPackages: ["ssh2"],

  poweredByHeader: false,

  allowedDevOrigins: ["lp.localhost", "bio.localhost", "me.localhost"],

  // A decisão de canonicalizar a barra passa primeiro pela validação de Host.
  skipTrailingSlashRedirect: true,
  // A reescrita usa a mesma autoridade interna que recebeu a requisição.
  skipProxyUrlNormalize: true,
  trailingSlash: false,

  images: {
    formats: ["image/avif", "image/webp"],
    // Domínios autorizados para capa de artigo hospedada fora.
    // Lista de permissões: qualquer host novo precisa entrar aqui, senão
    // o Next recusa otimizar a imagem — é o que impede o site de virar
    // proxy de imagem para terceiros.
    remotePatterns: [
      { protocol: "https", hostname: "corz.com.br" },
      { protocol: "https", hostname: "www.corz.com.br" },
      { protocol: "https", hostname: "agenciafleck.com.br" },
      { protocol: "https", hostname: "www.agenciafleck.com.br" },
    ],
    /**
     * Imagens locais.
     *
     * A regra geral não aceita busca: sem isso qualquer um poderia
     * pedir `/foto.png?1`, `?2`, `?3` e encher o cache do otimizador
     * com variantes da mesma imagem.
     *
     * A exceção é `?v=2` em `/clientes/`. Dois logotipos foram
     * recolorados sem mudar de nome, e tanto o cache do otimizador
     * quanto o do navegador guardam a versão antiga por muito tempo —
     * uma publicação nova, sozinha, continua servindo a imagem velha.
     * O sufixo troca a chave dos dois caches de uma vez. Ele é exato,
     * e não um curinga, justamente para não reabrir o problema acima.
     */
    localPatterns: [
      { pathname: "/**", search: "" },
      { pathname: "/clientes/**", search: "?v=2" },
    ],
  },

  experimental: {
    // PDF de até 15 MB e capa de até 3 MB no editor de materiais, além dos campos multipart.
    proxyClientMaxBodySize: "19mb",
    // Comprime a resposta no próprio Node quando não há proxy fazendo isso.
    optimizePackageImports: ["clsx", "date-fns"],
  },
};

export default nextConfig;
