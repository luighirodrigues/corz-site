const PDF = "/checklist/corz-checklist-ciberseguranca.pdf";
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
  | { download: typeof PDF; erro?: never }
  | { download?: never; erro: string };

const falha = {
  erro: "Não foi possível confirmar o envio. Tente novamente para baixar o checklist.",
};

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

    if (!resposta.ok) return falha;
    const confirmacao: { ok?: unknown; id?: unknown; download?: unknown } | null =
      await resposta.json();
    if (
      confirmacao?.ok === true &&
      typeof confirmacao.id === "string" &&
      confirmacao.id.trim() &&
      confirmacao.download === PDF
    ) {
      return { download: PDF };
    }
  } catch {
    return falha;
  }

  return falha;
}
