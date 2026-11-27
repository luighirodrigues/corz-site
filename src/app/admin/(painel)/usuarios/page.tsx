import { asc } from "drizzle-orm";
import { db, esquema } from "@/db";
import { CARGOS, CARGO_NOMES, type Cargo } from "@/lib/admin/permissoes";
import { exigirPermissao } from "@/lib/auth";
import FormularioGestao from "@/components/admin/FormularioGestao";

export const dynamic = "force-dynamic";
export const metadata = { title: "Usuários" };

const DESTINO = "/api/admin/acesso/usuarios";
const CAMPO = "rounded-md border border-[#dadcec] bg-white px-3 py-2 text-sm";

function CampoCargo({ inicial }: { inicial?: Cargo }) {
  return (
    <label className="grid gap-1 text-sm">
      Cargo
      <select name="cargo" className={CAMPO} defaultValue={inicial ?? "suporte"}>
        {CARGOS.map((cargo) => <option key={cargo} value={cargo}>{CARGO_NOMES[cargo]}</option>)}
      </select>
    </label>
  );
}

export default async function Usuarios() {
  await exigirPermissao("usuarios:gerenciar");
  const u = esquema.usuarios;
  const usuarios = await db.select({
    id: u.id, nome: u.nome, email: u.email, cargo: u.cargoPainel, ativo: u.ativo,
    convidadoEm: u.convidadoEm, conviteAceitoEm: u.conviteAceitoEm, doisFatores: u.doisFatores,
  }).from(u).orderBy(asc(u.nome));

  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold">Usuários</h1>
      <section className="space-y-3 rounded-xl border border-[#dadcec] bg-white p-5">
        <h2 className="font-display text-xl font-bold">Convidar usuário</h2>
        <FormularioGestao destino={DESTINO} rotulo="Enviar convite" limpar exigirTotp filhos={<>
          <label className="grid gap-1 text-sm">Nome<input name="nome" autoComplete="name" required maxLength={160} className={CAMPO} /></label>
          <label className="grid gap-1 text-sm">E-mail<input name="email" type="email" required maxLength={180} className={CAMPO} /></label>
          <CampoCargo />
        </>} />
      </section>
      <section className="divide-y divide-[#dadcec] rounded-xl border border-[#dadcec] bg-white">
        {usuarios.map((usuario) => (
          <details key={usuario.id} className="px-5 py-4">
            <summary className="cursor-pointer">
              <strong>{usuario.nome}</strong>
              <span className="ml-2 text-sm text-[#535678]">
                {usuario.email} · {CARGO_NOMES[usuario.cargo]} · {
                  usuario.convidadoEm && !usuario.conviteAceitoEm ? "Convite enviado" : usuario.ativo ? "Ativo" : "Desativado"
                } · {usuario.doisFatores ? "2FA cadastrado" : "2FA pendente"}
              </span>
            </summary>
            <div className="pt-3">
              <FormularioGestao
                destino={DESTINO}
                metodo="PATCH"
                rotulo="Salvar alterações"
                camposBooleanos={["ativo"]}
                exigirTotp
                filhos={<>
                  <input type="hidden" name="id" value={usuario.id} />
                  <CampoCargo inicial={usuario.cargo} />
                  <label className="grid gap-1 text-sm">
                    Situação
                    <select name="ativo" defaultValue={String(usuario.ativo)} className={CAMPO}>
                      <option value="true">Ativo</option><option value="false">Desativado</option>
                    </select>
                  </label>
                </>}
              />
            </div>
          </details>
        ))}
      </section>
    </div>
  );
}
