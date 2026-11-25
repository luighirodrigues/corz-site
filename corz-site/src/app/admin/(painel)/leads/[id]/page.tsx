import Link from "next/link";
import { notFound } from "next/navigation";
import FormularioGestao from "@/components/admin/FormularioGestao";
import { temPermissao } from "@/lib/admin/permissoes";
import { exigirPermissao } from "@/lib/auth";
import { formatarDataHora } from "@/lib/cliente";
import { buscarLead, ORIGENS_LEADS } from "@/lib/leads";
import { ultimasTentativasSalesforce } from "@/lib/salesforce";

export const metadata = { title: "Detalhes do lead" };

export default async function DetalhesLead({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await exigirPermissao("leads:ver");
  const { id } = await params;
  const lead = await buscarLead(id);
  if (!lead || lead.origem === "SUPORTE") notFound();
  const podeEnviar = temPermissao(sessao.cargo, "leads:salesforce");
  const tentativas = podeEnviar ? await ultimasTentativasSalesforce(id) : [];
  const enviado = tentativas.some(({ sucesso }) => sucesso);
  const detalhes = {
    "E-mail": lead.email, "Empresa": lead.empresa, "Cargo": lead.cargo, "Telefone": lead.telefone,
    "Origem": ORIGENS_LEADS[lead.origem], "Página": lead.pagina, "Unidades": lead.unidades,
    "Interesse": lead.interesse, "Recebido em": formatarDataHora(lead.criadoEm),
    "Aceite": lead.aceiteEm && formatarDataHora(lead.aceiteEm),
  };
  return (
    <div className="space-y-6">
      <Link href="/admin/leads" className="text-sm font-medium text-[#3f39bd] hover:underline">Voltar para leads</Link>
      <h1 className="font-display text-3xl font-bold">{lead.nome}</h1>
      <section className="space-y-4 rounded-xl border border-[#dadcec] bg-white p-5">
        <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {Object.entries(detalhes).map(([rotulo, valor]) => valor && (
            <div key={rotulo}>
              <dt className="text-[#535678]">{rotulo}</dt>
              <dd className="break-words font-medium">{valor}</dd>
            </div>
          ))}
        </dl>
        {Boolean(lead.utm) && (
          <dl className="grid gap-1 border-t border-[#dadcec] pt-3 text-sm">
            {Object.entries(lead.utm as Record<string, string>).map(([chave, valor]) => (
              <div key={chave} className="flex gap-2">
                <dt className="text-[#535678]">{chave}</dt><dd className="break-all">{valor}</dd>
              </div>
            ))}
          </dl>
        )}
        {lead.mensagem && <p className="whitespace-pre-wrap break-words text-sm">{lead.mensagem}</p>}
      </section>
      {podeEnviar && (
        <section className="space-y-4 rounded-xl border border-[#dadcec] bg-white p-5">
          <h2 className="font-display text-xl font-bold">Salesforce</h2>
          {!enviado && <FormularioGestao
            destino={`/api/admin/leads/${id}/salesforce`}
            rotulo={tentativas.length ? "Reenviar ao Salesforce" : "Enviar ao Salesforce"}
            filhos={null}
          />}
          {tentativas.length > 0 && (
            <ul className="divide-y divide-[#dadcec] text-sm">
              {tentativas.map((tentativa) => (
                <li key={tentativa.id} className="py-3">
                  <time className="text-[#535678]">{formatarDataHora(tentativa.criadoEm)}</time>
                  <p>{tentativa.sucesso ? `Enviado · ${tentativa.idRemoto}` : tentativa.erro}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
