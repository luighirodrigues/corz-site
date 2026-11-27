import { iguaisEmTempoConstante } from "@/lib/cifra";
import { manterCandidaturas } from "@/lib/candidaturas";
import { enviarAviso } from "@/lib/email";
import { processarFilaOmnisystem } from "@/lib/fila-omnisystem";
import { processarAviso } from "@/lib/notificacoes";
import { respostaJson } from "@/lib/requisicao";
import { enviarSalesforceAutomatico } from "@/lib/salesforce";
import { expirarLeads } from "@/lib/leads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const segredo = process.env.CRON_SEGREDO;
  const credencial = req.headers.get("authorization");
  if (!segredo || !credencial || !iguaisEmTempoConstante(credencial, `Bearer ${segredo}`)) {
    return respostaJson({ ok: false }, 401);
  }
  const resultados = await Promise.allSettled(Array.from({ length: 5 }, () => processarAviso(enviarAviso)));
  const [falhasCurriculos, leadsExpirados, omnisystem] = await Promise.all([
    manterCandidaturas(),
    expirarLeads(),
    processarFilaOmnisystem().catch(() => {
      console.error("[corz] Não foi possível processar a fila do Omnisystem.");
      return null;
    }),
  ]);
  await enviarSalesforceAutomatico();
  return respostaJson({
    ok: true,
    enviados: resultados.filter((r) => r.status === "fulfilled" && r.value === true).length,
    falhas: resultados.filter((r) => r.status === "rejected" || r.value === false).length,
    falhasCurriculos,
    leadsExpirados,
    omnisystem,
  });
}
