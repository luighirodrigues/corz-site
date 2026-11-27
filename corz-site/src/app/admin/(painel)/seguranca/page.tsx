import { and, asc, desc, eq, gt, isNotNull } from "drizzle-orm";
import { db, esquema } from "@/db";
import { consultarAuditoria, filtrosAuditoria } from "@/lib/admin/consulta-auditoria";
import { lerPolitica } from "@/lib/admin/dados-acesso";
import { exigirPermissao } from "@/lib/auth";
import { formatarDataHora } from "@/lib/cliente";
import FormularioGestao from "@/components/admin/FormularioGestao";

export const metadata = { title: "Segurança e auditoria" };
export const dynamic = "force-dynamic";

const DESTINO = "/api/admin/acesso/seguranca";
const CAMPO = "rounded-md border border-[#dadcec] bg-white px-3 py-2 text-sm";
const CARTAO = "space-y-4 rounded-xl border border-[#dadcec] bg-white p-5";
const CAMPOS = [
  { nome: "ocioMinutos", rotulo: "Inatividade da sessão (min)", min: 5, max: 1_440 },
  { nome: "tentativasPorEmail", rotulo: "Tentativas de login por e-mail", min: 3, max: 20 },
  { nome: "retencaoCurriculosMeses", rotulo: "Retenção de currículos (meses)", min: 1, max: 120 },
  { nome: "retencaoLeadsMeses", rotulo: "Retenção de leads (meses)", min: 1, max: 120 },
] as const;

export default async function Seguranca({
  searchParams,
}: {
  searchParams: Promise<{ usuarioId?: string; acao?: string }>;
}) {
  const atual = await exigirPermissao("seguranca:gerenciar");
  const filtros = filtrosAuditoria(await searchParams);
  const s = esquema.sessoes;
  const u = esquema.usuarios;
  const [politica, sessoes, eventos, usuarios] = await Promise.all([
    lerPolitica(),
    db.select({ id: s.id, nome: u.nome, agente: s.agente, ip: s.ip, ultimoUso: s.ultimoUso })
      .from(s).innerJoin(u, eq(s.usuarioId, u.id))
      .where(and(eq(u.ativo, true), isNotNull(s.confirmadaEm), gt(s.expiraEm, new Date())))
      .orderBy(desc(s.ultimoUso)).limit(200),
    consultarAuditoria(filtros, 100),
    db.select({ id: u.id, nome: u.nome }).from(u).orderBy(asc(u.nome)),
  ]);

  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold">Segurança e auditoria</h1>
      <section className={CARTAO}>
        <h2 className="font-display text-xl font-bold">Política de acesso e retenção</h2>
        <p className="text-sm text-[#535678]">A autenticação em duas etapas é obrigatória para todos os cargos.</p>
        <FormularioGestao destino={DESTINO} rotulo="Salvar política" numeros={CAMPOS.map(({ nome }) => nome)} exigirTotp filhos={
          <div className="grid gap-3 sm:grid-cols-2">
            {CAMPOS.map(({ nome, rotulo, min, max }) => (
              <label className="grid gap-1 text-sm" key={nome}>
                {rotulo}
                <input className={CAMPO} name={nome} type="number" min={min} max={max} required defaultValue={politica[nome]} />
              </label>
            ))}
          </div>
        } />
      </section>
      <section className={CARTAO}>
        <h2 className="font-display text-xl font-bold">Sessões ativas</h2>
        <ul className="divide-y divide-[#dadcec]">
          {sessoes.map((sessao) => (
            <li key={sessao.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-medium">{sessao.nome}{sessao.id === atual.sessaoId ? " · Sessão atual" : ""}</p>
                <p className="break-words text-sm text-[#535678]">{sessao.ip ?? "—"} · {formatarDataHora(sessao.ultimoUso)}</p>
                <p className="break-words text-xs text-[#535678]">{sessao.agente}</p>
              </div>
              <FormularioGestao destino={DESTINO} metodo="DELETE" rotulo="Revogar" filhos={
                <input type="hidden" name="id" value={sessao.id} />
              } />
            </li>
          ))}
        </ul>
        {sessoes.length === 0 && <p className="text-sm text-[#535678]">Nenhuma sessão ativa.</p>}
      </section>
      <section className={CARTAO}>
        <h2 className="font-display text-xl font-bold">Registro de atividades</h2>
        <form action="/admin/seguranca" className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm">
            Usuário
            <select name="usuarioId" defaultValue={filtros.usuarioId} className={CAMPO}>
              <option value="">Todos</option>
              {usuarios.map((usuario) => <option key={usuario.id} value={usuario.id}>{usuario.nome}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">Ação<input name="acao" defaultValue={filtros.acao} maxLength={80} className={CAMPO} /></label>
          <button className="rounded-md bg-[#3f39bd] px-4 py-2 text-sm text-white">Filtrar</button>
          <a className={CAMPO} href={`/api/admin/seguranca/auditoria?${new URLSearchParams(filtros)}`}>Exportar CSV</a>
        </form>
        <ul className="divide-y divide-[#dadcec]">
          {eventos.map((evento) => (
            <li key={evento.id} className="flex flex-wrap gap-x-4 gap-y-1 py-3 text-sm">
              <span>{formatarDataHora(evento.criadoEm)}</span>
              <strong>{evento.autor ?? "Sistema"}</strong>
              <span>{evento.acao}</span>
              <span className="text-[#535678]">{evento.entidade}</span>
            </li>
          ))}
        </ul>
        {eventos.length === 0 && <p className="text-sm text-[#535678]">Nenhum evento encontrado.</p>}
      </section>
    </div>
  );
}
