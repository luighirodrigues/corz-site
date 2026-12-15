export const CAMINHO_BIO = "/bio";
export const PREFIXO_CARTOES = "/me";

const ORIGENS_OFICIAIS = {
  site: "https://corz.com.br",
  landing: "https://lp.corz.com.br",
} as const;

type Dominio = keyof typeof ORIGENS_OFICIAIS;
type DominioPublico = Dominio | "painel";
type HostValido = {
  dominio: DominioPublico | "interno";
  origem: string;
  indexavel: boolean;
  siteLocal?: boolean;
};

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

function validarUrlOrigem(bruta: string, nome: string) {
  const origem = new URL(bruta);
  if (
    !["https:", "http:"].includes(origem.protocol) ||
    origem.username || origem.password || origem.pathname !== "/" ||
    origem.search || origem.hash || LOOPBACK.has(origem.hostname)
  ) {
    throw new Error(`A origem de ${nome} deve ser uma URL HTTP(S) pública sem caminho.`);
  }
  return origem;
}

export function origensPublicas() {
  const configuradas = {
    site: process.env.CORZ_ORIGEM_SITE,
    landing: process.env.CORZ_ORIGEM_LANDING,
  };

  const entradas = Object.entries(ORIGENS_OFICIAIS).map(([chave, padrao]) => {
    const dominio = chave as Dominio;
    return [dominio, validarUrlOrigem(configuradas[dominio] || padrao, dominio)] as const;
  });

  const painelBruto = process.env.CORZ_ORIGEM_PAINEL?.trim();
  const painel = painelBruto ? validarUrlOrigem(painelBruto, "painel") : undefined;
  const todas = painel ? [...entradas, ["painel", painel] as const] : entradas;

  if (new Set(todas.map(([, origem]) => origem.host)).size !== todas.length) {
    throw new Error("Configure um host distinto para cada domínio CORZ.");
  }
  return {
    ...(Object.fromEntries(entradas) as Record<Dominio, URL>),
    painel,
  };
}

function ambiente() {
  return process.env.CORZ_AMBIENTE || (
    process.env.NODE_ENV === "production" ? "homologacao"
      : process.env.NODE_ENV === "test" ? "teste"
      : "desenvolvimento"
  );
}

export function validarHost(host: string | null): HostValido | null {
  // Valide a autoridade antes da URL para rejeitar caminhos, espaços e listas.
  if (!host || !/^(?:[a-z0-9.-]+|\[::1\])(?::\d{1,5})?$/i.test(host)) return null;
  const autoridade = host.toLowerCase();
  const hostname = autoridade.replace(/:\d+$/, "");
  const modo = ambiente();
  if (LOOPBACK.has(hostname)) {
    try {
      return {
        dominio: "interno",
        origem: new URL(`http://${autoridade}`).origin,
        indexavel: false,
        siteLocal: modo === "teste" || modo === "desenvolvimento",
      };
    } catch {
      return null;
    }
  }

  const origens = origensPublicas();
  if (origens.painel) {
    const portaPadrao = origens.painel.protocol === "https:" ? 443 : 80;
    if (
      autoridade === origens.painel.host ||
      (!origens.painel.port && autoridade === `${origens.painel.host}:${portaPadrao}`)
    ) {
      return {
        dominio: "painel",
        origem: origens.painel.origin,
        indexavel: false,
      };
    }
  }
  for (const [chave, origem] of Object.entries(origens)) {
    if (chave === "painel" || !origem) continue;
    const dominio = chave as Dominio;
    const oficial = origem.origin === ORIGENS_OFICIAIS[dominio];
    const portaPadrao = origem.protocol === "https:" ? 443 : 80;
    const aliases = [origem.host];
    if (oficial && dominio === "site") aliases.push("www.corz.com.br");
    if (!aliases.some((alias) =>
      autoridade === alias || (!origem.port && autoridade === `${alias}:${portaPadrao}`)
    )) continue;

    return {
      dominio,
      origem: origem.origin,
      indexavel: modo === "producao" && oficial && (dominio === "site" || dominio === "landing"),
    };
  }

  return null;
}

export function sobPrefixo(caminho: string, prefixo: string) {
  return caminho === prefixo || caminho.startsWith(`${prefixo}/`);
}

const INTERNOS = ["/cartoes", "/checklist", "/lp"];
const RECURSO_BIO = /^\/bio-assets\/(?:apple-touch-icon\.png|compartilhar\.jpg|favicon\.(?:ico|svg)|icon-(?:192|512|maskable-512)\.png|simbolo\.svg|site\.webmanifest)$/;
const INFRA_RECURSOS = [
  "/favicon.ico", "/favicon-32.png", "/icone-192.png", "/icone-512.png",
  "/icone-maskable.png", "/apple-touch-icon.png", "/site.webmanifest",
];
const ROTA_CARTAO = /^\/me\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/(?:vcard|qr\.svg|qr\.png|foto))?$/;

const IMAGEM_INSTITUCIONAL = /^\/(?:_next\/static\/media|clientes|fotos|gradientes|marca|parceiros)\/(?:[a-z\d_-]+\/)*[a-z\d_.-]+\.(?:png|jpe?g|webp|avif|gif|svg|ico)$/i;

export function imagemEstaticaInstitucional(caminho: string) {
  return IMAGEM_INSTITUCIONAL.test(caminho);
}

const REDIRECIONAMENTOS_INSTITUCIONAIS = new Map([
  ["/solucoes/conectividade", "/solucoes/conectividade-redes"],
  ["/solucoes/redes", "/solucoes/conectividade-redes"],
  ["/solucoes/telecom", "/solucoes/conectividade-redes"],
  ["/solucoes/servidores", "/solucoes/cloud-datacenter"],
  ["/solucoes/modern-workplace", "/solucoes/ti-produtividade"],
  ["/sobre/imprensa", "/sobre"],
  ["/sobre/equipe", "/sobre"],
  ["/solucoes/pabx-em-nuvem", "/solucoes/ti-produtividade"],
  ["/solucoes/laboratorio", "/solucoes/ti-produtividade"],
  ["/solucoes/desenvolvimento", "/solucoes/ti-produtividade"],
  ["/solucoes/seguranca", "/solucoes/ciberseguranca"],
]);

type Rota = { tipo: "seguir" } | { tipo: "reescrever" | "redirecionar"; destino: string } | { tipo: "negar" };
const SEGUIR = { tipo: "seguir" } as const;
const NEGAR = { tipo: "negar" } as const;

export function rotaDoDominio(host: HostValido, caminho: string, metodo: string): Rota {
  const leitura = metodo === "GET" || metodo === "HEAD";
  if (host.dominio === "interno" && caminho === "/api/saude" && leitura) return SEGUIR;

  if (host.dominio === "painel") {
    if (caminho === "/") return { tipo: "redirecionar", destino: "/admin" };
    if (sobPrefixo(caminho, "/admin") || sobPrefixo(caminho, "/api/admin")) return SEGUIR;
    if (
      leitura && (
        caminho === "/robots.txt" ||
        sobPrefixo(caminho, "/api/midias") ||
        caminho.startsWith("/_next/static/") ||
        caminho.startsWith("/_next/image") ||
        caminho.startsWith("/marca/") ||
        caminho.startsWith("/fotos/") ||
        INFRA_RECURSOS.includes(caminho)
      )
    ) return SEGUIR;
    return NEGAR;
  }

  const institucional = host.dominio === "site" || host.siteLocal;
  if (institucional) {
    if (sobPrefixo(caminho, CAMINHO_BIO)) {
      return caminho === CAMINHO_BIO && leitura ? SEGUIR : NEGAR;
    }
    if (sobPrefixo(caminho, "/bio-assets")) {
      return leitura && RECURSO_BIO.test(caminho)
        ? { tipo: "reescrever", destino: CAMINHO_BIO + caminho.slice("/bio-assets".length) }
        : NEGAR;
    }
    if (sobPrefixo(caminho, PREFIXO_CARTOES)) {
      return leitura && ROTA_CARTAO.test(caminho)
        ? { tipo: "reescrever", destino: "/cartoes" + caminho.slice(PREFIXO_CARTOES.length) }
        : NEGAR;
    }
    if (INTERNOS.some((prefixo) => sobPrefixo(caminho, prefixo))) return NEGAR;
    if (host.dominio === "site" && process.env.CORZ_ORIGEM_PAINEL?.trim() && (sobPrefixo(caminho, "/admin") || sobPrefixo(caminho, "/api/admin"))) {
      return NEGAR;
    }
    const destino = REDIRECIONAMENTOS_INSTITUCIONAIS.get(caminho);
    return destino ? { tipo: "redirecionar", destino } : SEGUIR;
  }
  if (host.dominio === "interno") return NEGAR;

  if (host.dominio === "landing") {
    if (caminho === "/api/leads" && metodo === "POST") return SEGUIR;
    if (leitura && caminho.startsWith("/lp/")) return SEGUIR;
  }
  if (!leitura || INTERNOS.some((prefixo) => sobPrefixo(caminho, prefixo))) return NEGAR;

  if (
    caminho === "/robots.txt" || caminho === "/sitemap.xml" ||
    caminho.startsWith("/_next/static/") ||
    caminho.startsWith("/marca/") || INFRA_RECURSOS.includes(caminho)
  ) return SEGUIR;

  if (host.dominio === "landing" && caminho === "/") return { tipo: "reescrever", destino: "/checklist" };
  return NEGAR;
}

export function indexavelNaRota(host: HostValido | null, caminho: string) {
  return !!host?.indexavel &&
    !caminho.startsWith("/materiais/") &&
    ![CAMINHO_BIO, "/bio-assets", PREFIXO_CARTOES, "/cartoes", "/admin", "/api/admin", "/api/materiais"].some((prefixo) => sobPrefixo(caminho, prefixo));
}

export function origemOficial(dominio: Dominio) {
  return ORIGENS_OFICIAIS[dominio];
}
