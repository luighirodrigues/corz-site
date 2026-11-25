/** Criação inicial e manutenção de contas do painel pelo terminal. */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, esquema } from "../src/db";
import {
  alterarConta, emailAcesso, ErroAcesso, gerarHashSenha, nomeAcesso, papelLegado, registrarAuditoria, revogarSessoes,
} from "../src/lib/admin/dados-acesso";
import { CARGOS, ehCargo } from "../src/lib/admin/permissoes";

const usuarios = esquema.usuarios;
const tokens = esquema.tokensAcesso;
function lerEmail(email: string | undefined) {
  const entrada = emailAcesso.safeParse(email);
  if (!entrada.success) throw new ErroAcesso("Informe um e-mail válido.", 422);
  return entrada.data;
}

function lerCargo(valor: string | undefined) {
  const normalizado = valor?.toLowerCase();
  const cargo = normalizado === "editor" || normalizado === "autor" ? "conteudo" : normalizado;
  if (!ehCargo(cargo)) throw new ErroAcesso(`Cargo inválido. Use ${CARGOS.join(", ")}.`, 422);
  return cargo;
}

async function criar(nome: string | undefined, email: string, cargo: ReturnType<typeof lerCargo>) {
  const entrada = nomeAcesso.safeParse(nome);
  if (!entrada.success) throw new ErroAcesso("Informe um nome de 2 a 120 caracteres.", 422);

  const senha = randomBytes(20).toString("base64url");
  const senhaHash = await gerarHashSenha(senha);
  const id = await db.transaction(async (transacao) => {
    const [usuario] = await transacao.insert(usuarios).values({
      nome: entrada.data,
      email,
      senhaHash,
      cargoPainel: cargo,
      papel: papelLegado(cargo),
    }).onConflictDoNothing({ target: usuarios.email }).returning({ id: usuarios.id });
    if (!usuario) throw new ErroAcesso("Já existe uma conta com esse e-mail.", 409);
    await registrarAuditoria({
      acao: "criar_conta_cli", entidade: "usuario", entidadeId: usuario.id, detalhe: { cargo },
    }, transacao);
    return usuario.id;
  });

  console.log("\n  Conta criada.\n");
  console.log(`  Nome   : ${entrada.data}`);
  console.log(`  E-mail : ${email}`);
  console.log(`  Cargo  : ${cargo}`);
  console.log(`  Senha  : ${senha}`);
  console.log(`  ID     : ${id}\n`);
  console.log("  Entregue a senha por canal seguro. O painel exigirá a configuração do segundo fator no primeiro acesso.\n");
}

async function trocarSenha(email: string) {
  const senha = randomBytes(20).toString("base64url");
  const senhaHash = await gerarHashSenha(senha);
  await db.transaction(async (transacao) => {
    const [usuario] = await transacao.select().from(usuarios).where(eq(usuarios.email, email)).for("update");
    if (!usuario) throw new ErroAcesso("Usuário não encontrado.", 404);
    if (usuario.convidadoEm && !usuario.conviteAceitoEm) {
      throw new ErroAcesso("A conta ainda aguarda a aceitação do convite.", 409);
    }
    const agora = new Date();
    await transacao.update(usuarios).set({
      senhaHash, senhaAlteradaEm: agora, atualizadoEm: agora,
    }).where(eq(usuarios.id, usuario.id));
    await transacao.delete(tokens).where(and(eq(tokens.usuarioId, usuario.id), eq(tokens.tipo, "recuperacao")));
    await revogarSessoes(usuario.id, transacao);
    await registrarAuditoria({
      acao: "redefinir_senha_cli", entidade: "usuario", entidadeId: usuario.id,
    }, transacao);
  });
  console.log(`\n  Nova senha de ${email}: ${senha}`);
  console.log("  Todas as sessões abertas foram encerradas.\n");
}

async function listar() {
  const contas = await db.select({
    nome: usuarios.nome,
    email: usuarios.email,
    cargo: usuarios.cargoPainel,
    ativo: usuarios.ativo,
    doisFatores: usuarios.doisFatores,
  }).from(usuarios).orderBy(usuarios.email);

  console.log("");
  for (const conta of contas) {
    console.log(
      `  ${conta.ativo ? "●" : "○"} ${conta.email.padEnd(34)} ${conta.cargo.padEnd(10)} ${conta.doisFatores ? "2FA" : "   "}  ${conta.nome}`
    );
  }
  console.log("");
}

async function principal() {
  const [comando, primeiro, segundo, terceiro] = process.argv.slice(2);
  switch (comando) {
    case "criar":
      await criar(primeiro, lerEmail(segundo), lerCargo(terceiro ?? "conteudo"));
      break;
    case "senha":
      await trocarSenha(lerEmail(primeiro));
      break;
    case "cargo": {
      const email = lerEmail(primeiro);
      const cargo = lerCargo(segundo);
      await alterarConta({ email }, { cargo }, {});
      console.log(`\n  Cargo de ${email} atualizado para ${cargo}.\n`);
      break;
    }
    case "desativar": {
      const email = lerEmail(primeiro);
      await alterarConta({ email }, { ativo: false }, {});
      console.log(`\n  ${email} está desativado.\n`);
      break;
    }
    case "listar":
      await listar();
      break;
    default:
      console.log(`
  Uso:
    npm run usuario -- criar "Nome Completo" email@corz.com.br admin
    npm run usuario -- senha email@corz.com.br
    npm run usuario -- cargo email@corz.com.br gerente
    npm run usuario -- desativar email@corz.com.br
    npm run usuario -- listar
`);
      process.exitCode = 1;
  }
}

principal().then(() => process.exit(process.exitCode ?? 0)).catch((erro) => {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
});
