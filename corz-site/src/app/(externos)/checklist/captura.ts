const utms = ["source", "medium", "campaign", "term", "content"] as const;

export type CamposChecklist = {
  nome: string;
  email: string;
  empresa: string;
  cargo: string;
  unidades: string;
  telefone: string;
  site: string;
};

type ResultadoChecklist =
  | { entrega: "email"; erro?: never }
  | { entrega?: never; erro: string };

const falha = {
  erro: "Não foi possível registrar sua solicitação. Tente novamente em instantes.",
};

const limitePadrao = "Muitos envios seguidos. Tente novamente em alguns minutos.";

export async function enviarChecklist(
  campos: CamposChecklist,
  pagina: URL,
  chave: string,
  requisitar: typeof fetch = fetch,
): Promise<ResultadoChecklist> {
  const utm = Object.fromEntries(
    utms
      .map((campo) => [campo, pagina.searchParams.get(`utm_${campo}`)] as const)
      .filter(([, valor]) => valor),
  );

  try {
    const resposta = await requisitar("/api/leads", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": chave,
      },
      body: JSON.stringify({
        ...campos,
        tipo: "MATERIAL",
        origem: "CHECKLIST",
        aceite: true,
        pagina: pagina.host + pagina.pathname,
        utm,
      }),
    });

    if (resposta.status === 422) {
      return { erro: "Revise os dados do formulário e tente novamente." };
    }

    if (resposta.status === 429) {
      const corpo: unknown = await resposta.json().catch(() => null);
      const erro = corpo && typeof corpo === "object" && "erro" in corpo &&
        typeof corpo.erro === "string" && corpo.erro.trim()
        ? corpo.erro
        : limitePadrao;
      return { erro };
    }

    if (resposta.status !== 202) return falha;

    const confirmacao: { ok?: unknown; entrega?: unknown } | null =
      await resposta.json().catch(() => null);
    if (confirmacao?.ok === true && confirmacao.entrega === "email") {
      return { entrega: "email" };
    }
  } catch {
    return falha;
  }

  return falha;
}
