import { headers } from "next/headers";

export function proxiesConfiaveis(env: Record<string, string | undefined> = process.env) {
  const bruto = env.CORZ_PROXIES_CONFIAVEIS?.trim();
  if (!bruto) return 1;
  if (!/^\d+$/.test(bruto)) return 1;
  return Math.min(Number(bruto), 10);
}

/**
 * Extrai o IP do cliente descontando o número configurado de proxies
 * confiáveis a partir da direita de `X-Forwarded-For`, impedindo que um
 * cliente forje o primeiro salto quando o proxy apenas acrescenta valores.
 */
export function extrairIpDoCliente(
  cabecalhos: Pick<Headers, "get">,
  env: Record<string, string | undefined> = process.env
) {
  const proxies = proxiesConfiaveis(env);
  if (proxies > 0) {
    const encaminhado = cabecalhos.get("x-forwarded-for");
    if (encaminhado) {
      const saltos = encaminhado
        .split(",")
        .map((parte) => parte.trim())
        .filter(Boolean);
      if (saltos.length > 0) {
        const indice = Math.max(0, saltos.length - proxies);
        return saltos[indice]!.slice(0, 64);
      }
    }
  }
  return (cabecalhos.get("x-real-ip")?.trim() || "desconhecido").slice(0, 64);
}

export async function ipDoCliente() {
  return extrairIpDoCliente(await headers());
}

export class ErroCorpoGrande extends Error {}

/**
 * Lê um corpo JSON com teto de bytes estrito (padrão 64 KB), protegendo
 * rotas públicas contra payloads inflados mesmo quando `proxyClientMaxBodySize`
 * no Next é alto por causa de uploads administrativos.
 */
export async function lerJsonLimitado(req: Request, limiteBytes = 64 * 1024): Promise<unknown> {
  const tamanhoDeclarado = Number(req.headers.get("content-length"));
  if (Number.isFinite(tamanhoDeclarado) && tamanhoDeclarado > limiteBytes) {
    throw new ErroCorpoGrande("Requisição muito grande.");
  }
  if (!req.body) {
    const texto = await req.text();
    if (Buffer.byteLength(texto, "utf8") > limiteBytes) {
      throw new ErroCorpoGrande("Requisição muito grande.");
    }
    return JSON.parse(texto);
  }

  const leitor = req.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.byteLength;
      if (total > limiteBytes) {
        await leitor.cancel().catch(() => {});
        throw new ErroCorpoGrande("Requisição muito grande.");
      }
      partes.push(value);
    }
  } finally {
    leitor.releaseLock();
  }
  const texto = Buffer.concat(partes.map((p) => Buffer.from(p.buffer, p.byteOffset, p.byteLength))).toString("utf8");
  return JSON.parse(texto);
}

export async function agenteDoCliente() {
  const h = await headers();
  return (h.get("user-agent") ?? "").slice(0, 400);
}

/* ------------------------------------------------------------------
   Limitador de taxa em memória.

   Suficiente para uma instância única, que é o cenário de implantação
   previsto (VPS ou contêiner único). Em execução com várias réplicas,
   trocar o Mapa por Redis mantendo esta mesma assinatura — nenhum
   chamador precisa mudar.
   ------------------------------------------------------------------ */

type Janela = { contagem: number; expiraEm: number };
const janelas = new Map<string, Janela>();

export function limitar(
  chave: string,
  { limite, janelaMs }: { limite: number; janelaMs: number }
): { permitido: boolean; restante: number; esperarMs: number } {
  const agora = Date.now();
  const atual = janelas.get(chave);

  if (!atual || atual.expiraEm <= agora) {
    janelas.set(chave, { contagem: 1, expiraEm: agora + janelaMs });
    return { permitido: true, restante: limite - 1, esperarMs: 0 };
  }

  atual.contagem += 1;
  if (atual.contagem > limite) {
    return {
      permitido: false,
      restante: 0,
      esperarMs: atual.expiraEm - agora,
    };
  }

  return {
    permitido: true,
    restante: limite - atual.contagem,
    esperarMs: 0,
  };
}

/** Remove janelas vencidas para o Mapa não crescer sem limite. */
if (typeof setInterval === "function") {
  const limpeza = setInterval(() => {
    const agora = Date.now();
    for (const [chave, janela] of janelas) {
      if (janela.expiraEm <= agora) janelas.delete(chave);
    }
  }, 60_000);
  // Não segura o processo aberto em ambientes de execução curta.
  limpeza.unref?.();
}

export function respostaJson(dados: unknown, status = 200) {
  return Response.json(dados, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * A requisição saiu do próprio site?
 *
 * Os formulários públicos não têm sessão, então não dá para usar o
 * mesmo par de cookies do painel. O que dá para exigir é que `Origin`
 * (ou `Referer`, para quem não manda o primeiro) aponte para o próprio
 * host. Não é barreira contra alguém determinado — quem forja
 * cabeçalho passa —, mas elimina a maior parte do envio automatizado,
 * que descobre o endereço do formulário e passa a chamá-lo direto, sem
 * nunca carregar a página.
 *
 * Requisição sem `Origin` nem `Referer` é aceita: cliente legítimo
 * antigo e algumas configurações de privacidade os removem, e recusar
 * aí custaria formulário de gente real.
 */
export async function mesmaOrigem(req: Request) {
  const h = await headers();
  const origem = req.headers.get("origin") ?? h.get("origin");
  const referencia = req.headers.get("referer") ?? h.get("referer");
  const bruto = origem ?? referencia;
  if (!bruto) return true;

  const host = h.get("host");
  if (!host) return true;

  try {
    return new URL(bruto).host === host;
  } catch {
    return false;
  }
}
