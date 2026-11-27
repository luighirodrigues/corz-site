import Link from "next/link";
import { notFound } from "next/navigation";
import FormularioGestao from "@/components/admin/FormularioGestao";
import { exigirPermissao } from "@/lib/auth";
import { temPermissao } from "@/lib/admin/permissoes";
import { CATEGORIA, CRITICIDADE, ROTULOS_STATUS, STATUS_CHAMADOS, buscarChamado, listarResponsaveisChamado } from "@/lib/chamados";
import { formatarDataHora } from "@/lib/cliente";
import { AtualizarHistorico, FormularioResposta } from "./FormularioResposta";

export const metadata = { title: "Atendimento de chamado" };

const caixa = "min-w-0 space-y-4 rounded-lg border border-petroleo/15 bg-white p-5";
const campo = "rounded-md border border-petroleo/20 bg-white px-3 py-2";
const envio = { pendente: "Na fila", processando: "Enviando", enviado: "E-mail enviado", falhou: "Falha no envio" };
const estadosOmnisystem = {
  triagem: "Aguardando triagem da equipe",
  pendente: "Aguardando envio",
  enviando: "Enviando",
  enviado: "Ordem criada",
  falhou: "Envio recusado",
  incerto: "Aguardando conferência manual",
  descartado: "Envio descartado",
};

export default async function DetalheChamado({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await exigirPermissao("chamados:ver");
  const { id } = await params;
  const resultado = await buscarChamado(id);
  if (!resultado) notFound();
  const { chamado, responsavel, eventos } = resultado;
  const podeResponder = temPermissao(sessao.cargo, "chamados:responder");
  const equipe = podeResponder ? await listarResponsaveisChamado() : [];
  const destino = `/api/admin/chamados/${chamado.id}`;
  const dados = [
    ["Cliente", chamado.nome], ["Empresa", chamado.empresa], ["Unidade", chamado.unidade],
    ["E-mail", chamado.email], ["Telefone", chamado.telefone], ["Criticidade", CRITICIDADE[chamado.criticidade]],
  ];

  return (
    <div className="space-y-7">
      <header className="space-y-2">
        <Link className="text-sm font-medium text-[#3f39bd]" href="/admin/chamados">Voltar aos chamados</Link>
        <h1 className="font-display text-[2rem] font-bold leading-tight text-tinta-900">{chamado.protocolo} · {CATEGORIA[chamado.categoria]}</h1>
        <p className="text-sm text-tinta-900/65">Aberto em {formatarDataHora(chamado.criadoEm)}</p>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_19rem]">
        <div className="space-y-6">
          <section className={caixa} aria-labelledby="descricao-chamado">
            <h2 id="descricao-chamado" className="text-lg font-semibold">Descrição</h2>
            <p className="break-words whitespace-pre-wrap text-sm leading-relaxed">{chamado.descricao}</p>
          </section>
          <section className={caixa} aria-labelledby="historico-chamado">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="historico-chamado" className="text-lg font-semibold">Histórico</h2>
              <AtualizarHistorico />
            </div>
            <ol className="space-y-4 border-l border-petroleo/20 pl-4">
              {eventos.map((evento) => (
                <li key={evento.id} className="space-y-1.5 text-sm">
                  <p className="text-xs text-tinta-900/60">{formatarDataHora(evento.criadoEm)} · {evento.autorNome ?? "Sistema"}</p>
                  {evento.tipo === "abertura" && <p>Chamado aberto pelo formulário do site.</p>}
                  {evento.tipo === "atualizacao" && (
                    <>
                      {evento.statusAnterior && evento.statusNovo && <p>Status alterado de {ROTULOS_STATUS[evento.statusAnterior]} para {ROTULOS_STATUS[evento.statusNovo]}.</p>}
                      {evento.responsavelAnterior && evento.responsavelNovo && <p>Responsável alterado de {evento.responsavelAnterior} para {evento.responsavelNovo}.</p>}
                    </>
                  )}
                  {evento.mensagem && <p className="break-words whitespace-pre-wrap">{evento.mensagem}</p>}
                  {evento.notificacaoEstado && <p className="text-xs font-medium">{envio[evento.notificacaoEstado]}</p>}
                  {evento.notificacaoEstado === "falhou" && podeResponder && (
                    <FormularioGestao destino={`${destino}/notificacoes/${evento.id}`} rotulo="Reenviar aviso" filhos={null} />
                  )}
                </li>
              ))}
            </ol>
          </section>
          {podeResponder && (
            <section className={caixa}>
              {chamado.omnisystemClienteId && chamado.omnisystemEmailVerificado !== true && (
                <p role="alert" className="rounded-md border border-alerta/40 bg-alerta/10 px-3 py-2 text-sm text-tinta-900">
                  {chamado.omnisystemEmailVerificado === false
                    ? `Atenção: o e-mail informado (${chamado.email}) não corresponde aos contatos cadastrados do cliente #${chamado.omnisystemClienteId} no Omnisystem. Confirme a identidade antes de responder.`
                    : `Atenção: o e-mail informado (${chamado.email}) ainda não foi confirmado para o cliente #${chamado.omnisystemClienteId} no Omnisystem. Confirme a identidade antes de responder.`}
                </p>
              )}
              <FormularioResposta destino={`${destino}/respostas`} />
            </section>
          )}
        </div>

        <aside className="space-y-6">
          {chamado.omnisystemEstado && (
            <section className={caixa} aria-labelledby="integracao-chamado">
              <h2 id="integracao-chamado" className="text-lg font-semibold">Omnisystem</h2>
              <p className="text-sm">{estadosOmnisystem[chamado.omnisystemEstado]}</p>
              {chamado.omnisystemClienteId && <p className="text-sm">Cliente #{chamado.omnisystemClienteId}</p>}
              {chamado.omnisystemId && <p className="text-sm">Ordem de serviço #{chamado.omnisystemId}</p>}
              {chamado.omnisystemErroHttp && <p className="text-sm">Resposta HTTP {chamado.omnisystemErroHttp}</p>}
              {chamado.omnisystemClienteId && chamado.omnisystemEmailVerificado !== true && (
                <p className="rounded-md border border-alerta/40 bg-alerta/10 px-3 py-2 text-xs text-tinta-900">
                  {chamado.omnisystemEmailVerificado === false
                    ? "O e-mail deste chamado não consta nos contatos cadastrados do cliente no Omnisystem."
                    : "Não foi possível confirmar automaticamente se o e-mail pertence ao cliente vinculado."}
                </p>
              )}
              {chamado.omnisystemEstado === "triagem" && podeResponder && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <FormularioGestao
                    destino={`${destino}/omnisystem`}
                    rotulo="Aprovar e enviar ao Omnisystem"
                    confirmacao="Confirma o envio deste chamado para o Omnisystem em nome do cliente vinculado?"
                    filhos={<input type="hidden" name="acao" value="aprovar" />}
                  />
                  <FormularioGestao
                    destino={`${destino}/omnisystem`}
                    rotulo="Descartar envio"
                    filhos={<input type="hidden" name="acao" value="descartar" />}
                  />
                </div>
              )}
              {chamado.omnisystemEstado === "incerto" && <p className="text-sm">Confira as ordens do cliente no Omnisystem antes de criar outra.</p>}
            </section>
          )}
          <section className={caixa} aria-labelledby="atendimento-chamado">
            <h2 id="atendimento-chamado" className="text-lg font-semibold">Atendimento</h2>
            <p className="text-sm">{ROTULOS_STATUS[chamado.status]} · {responsavel ?? "Sem responsável"}</p>
            {podeResponder && (
              <FormularioGestao key={`${chamado.status}:${chamado.responsavelId}`} metodo="PATCH" rotulo="Salvar atendimento" destino={destino} filhos={(
                <div className="grid w-full gap-3">
                  <label className="grid gap-1 text-sm">Status
                    <select className={campo} name="status" defaultValue={chamado.status}>
                      {STATUS_CHAMADOS.map((status) => <option key={status} value={status}>{ROTULOS_STATUS[status]}</option>)}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm">Responsável
                    <select className={campo} name="responsavelId" defaultValue={chamado.responsavelId ?? ""}>
                      <option value="">Sem responsável</option>
                      {chamado.responsavelId && !equipe.some(({ id }) => id === chamado.responsavelId) && (
                        <option value={chamado.responsavelId}>{responsavel}</option>
                      )}
                      {equipe.map(({ id, nome }) => <option key={id} value={id}>{nome}</option>)}
                    </select>
                  </label>
                </div>
              )} />
            )}
          </section>
          <section className={caixa} aria-labelledby="contato-chamado">
            <h2 id="contato-chamado" className="text-lg font-semibold">Dados do chamado</h2>
            <dl className="space-y-3 text-sm">
              {dados.map(([rotulo, valor]) => valor && <div key={rotulo}><dt className="text-xs text-tinta-900/60">{rotulo}</dt><dd className="break-words">{valor}</dd></div>)}
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}
