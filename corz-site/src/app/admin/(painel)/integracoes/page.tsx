import FormularioGestao from "@/components/admin/FormularioGestao";
import { exigirPermissao } from "@/lib/auth";
import { lerAvisosCandidatura } from "@/lib/candidaturas";
import { lerConfigSalesforce } from "@/lib/salesforce";

export const metadata = { title: "Integrações" };

export default async function Integracoes() {
  await exigirPermissao("integracoes:gerenciar");
  const [aviso, salesforce] = await Promise.all([lerAvisosCandidatura(), lerConfigSalesforce()]);
  const campo = "w-full rounded-md border border-[#dadcec] bg-white px-3 py-2";
  const destinoSalesforce = "/api/admin/integracoes/salesforce";
  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold">Integrações</h1>
      <section className="space-y-4 rounded-xl border border-[#dadcec] bg-white p-5">
        <h2 className="font-display text-xl font-bold">Salesforce</h2>
        <FormularioGestao
          destino={destinoSalesforce}
          rotulo="Salvar integração"
          camposBooleanos={["automatico"]}
          listas={["destinatarios"]}
          agrupamento="destinos"
          exigirTotp
          filhos={<div className="grid gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="automatico" value="true" defaultChecked={salesforce.automatico} />
              Enviar novos leads automaticamente
            </label>
            <label className="grid gap-1 text-sm">
              ID do responsável padrão no Salesforce
              <input className={campo} name="responsavel" defaultValue={salesforce.responsavel} maxLength={18} />
            </label>
            <fieldset className="grid gap-2 sm:grid-cols-3">
              <legend className="mb-1 text-sm font-medium">Mapeamento para campos do Lead</legend>
              {Object.entries(salesforce.destinos).map(([origem, destino]) => (
                <label key={origem} className="grid gap-1 text-sm capitalize">
                  {origem}
                  <input
                    className={campo}
                    name={`destinos.${origem}`}
                    defaultValue={destino}
                    maxLength={80}
                    required={origem === "nome" || origem === "empresa"}
                  />
                </label>
              ))}
            </fieldset>
            <label className="grid gap-1 text-sm">
              Destinatários dos avisos de lead, separados por vírgula ou linha
              <textarea name="destinatarios" rows={3} className={campo} defaultValue={salesforce.destinatarios.join("\n")} />
            </label>
          </div>}
        />
        <FormularioGestao destino={destinoSalesforce} rotulo="Testar conexão" filhos={
          <input type="hidden" name="acao" value="testar" />
        } />
      </section>
      <section className="space-y-4 rounded-xl border border-[#dadcec] bg-white p-5">
        <h2 className="font-display text-xl font-bold">Avisos de candidatura</h2>
        <FormularioGestao
          destino="/api/admin/integracoes/candidaturas"
          rotulo="Salvar avisos"
          camposBooleanos={["ativo"]}
          listas={["outros"]}
          exigirTotp
          filhos={<div className="grid max-w-lg gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="ativo" value="true" defaultChecked={aviso.ativo} />
              Enviar aviso de novas candidaturas
            </label>
            <label className="grid gap-1 text-sm">
              E-mail do RH
              <input name="rh" type="email" className={campo} defaultValue={aviso.rh} />
            </label>
            <label className="grid gap-1 text-sm">
              Outros destinatários, separados por vírgula ou linha
              <textarea name="outros" rows={3} className={campo} defaultValue={aviso.outros.join("\n")} />
            </label>
          </div>}
        />
      </section>
    </div>
  );
}
