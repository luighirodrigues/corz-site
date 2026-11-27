import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, esquema } from "@/db";
import { exigirPermissao } from "@/lib/auth";
import { candidaturaAvisoChave, linkCurriculo } from "@/lib/candidaturas";
import { formatarDataHora } from "@/lib/cliente";
import FormularioGestao from "@/components/admin/FormularioGestao";

export const metadata = { title: "Candidatura" };

export default async function Curriculo({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await exigirPermissao("curriculos:ver");
  const { id } = await params;
  const [registro] = await db.select().from(esquema.candidaturas).where(eq(esquema.candidaturas.id, id));
  if (!registro || registro.estado === "pendente") notFound();
  const [aviso] = await db.select({ estado: esquema.notificacoes.estado }).from(esquema.notificacoes)
    .where(eq(esquema.notificacoes.chave, candidaturaAvisoChave(id)));
  const destino = `/api/admin/curriculos/${id}`;
  const detalhes = {
    "Área": registro.area,
    "E-mail": registro.email,
    "Telefone": registro.telefone,
    "LinkedIn": registro.linkedin,
    "Instagram": registro.instagram,
    "Recebido em": formatarDataHora(registro.confirmadoEm),
  };

  return (
    <div className="space-y-6">
      <Link href="/admin/curriculos" className="text-sm font-medium text-[#3f39bd] hover:underline">Voltar para currículos</Link>
      <h1 className="font-display text-3xl font-bold">{registro.nome}</h1>
      <section className="space-y-4 rounded-xl border border-[#dadcec] bg-white p-5">
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          {Object.entries(detalhes).map(([rotulo, valor]) => valor && (
            <div key={rotulo}>
              <dt className="text-[#535678]">{rotulo}</dt>
              <dd className="break-words font-medium">{valor}</dd>
            </div>
          ))}
        </dl>
        {registro.mensagem && <p className="whitespace-pre-wrap break-words text-sm">{registro.mensagem}</p>}
        {registro.estado === "excluindo" ? <p>Exclusão pendente.</p> : (
          <a
            href={linkCurriculo(id, sessao.sessaoId)}
            referrerPolicy="no-referrer"
            className="inline-block rounded-md bg-[#3f39bd] px-4 py-2 text-sm font-medium text-white"
          >
            Abrir currículo
          </a>
        )}
        {aviso && registro.estado !== "excluindo" && <div className="space-y-2 text-sm">
          <p>Aviso por e-mail: {aviso.estado === "falhou" ? "falhou" : aviso.estado === "enviado" ? "enviado" : "aguardando envio"}.</p>
          {aviso.estado === "falhou" && <FormularioGestao destino={destino} rotulo="Reenviar aviso" filhos={null} />}
        </div>}
        <FormularioGestao
          destino={destino}
          metodo="DELETE"
          rotulo={registro.estado === "excluindo" ? "Retomar exclusão" : "Excluir currículo"}
          confirmacao="Excluir definitivamente esta candidatura e o currículo associado?"
          filhos={null}
        />
      </section>
    </div>
  );
}
