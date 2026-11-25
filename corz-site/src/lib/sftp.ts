import { createHash, timingSafeEqual } from "node:crypto";
import { Client, type SFTPWrapper, type Stats } from "ssh2";

type Variante = "temporario" | "final";
type Ambiente = Record<string, string | undefined>;
const TAMANHO_MAXIMO = 5 * 1024 * 1024;
const TIMEOUT = 25_000;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function nome(id: string, variante: Variante) {
  if (!UUID.test(id)) throw new Error("Identificador SFTP inválido.");
  return `${id}.${variante === "temporario" ? "pendente" : "arquivo"}`;
}

function configurar(env: Ambiente) {
  const host = env.SFTP_HOST;
  const username = env.SFTP_USUARIO;
  const port = Number(env.SFTP_PORTA || "22");
  const diretorio = env.SFTP_DIRETORIO;
  const chave = env.SFTP_CHAVE_PRIVADA_BASE64;
  const fingerprint = env.SFTP_HOST_FINGERPRINT;
  if (!host || !username || !chave || !fingerprint || !/^SHA256:[A-Za-z0-9+/]{43}$/.test(fingerprint) ||
      !Number.isInteger(port) || port < 1 || port > 65535 || !diretorio ||
      !/^\/(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(diretorio)) {
    throw new Error("Configuração de armazenamento SFTP incompleta ou inválida.");
  }
  return {
    diretorio,
    host,
    username,
    port,
    privateKey: Buffer.from(chave, "base64"),
    passphrase: env.SFTP_CHAVE_SENHA,
    digest: Buffer.from(fingerprint.slice(7), "base64"),
  };
}

function chamada<T>(inicio: (retorno: (erro?: Error | null, valor?: T) => void) => void) {
  return new Promise<T>((resolve, reject) => inicio((erro, valor) => {
    if (erro) reject(erro);
    else resolve(valor as T);
  }));
}

async function operar<T>(env: Ambiente, acao: (sftp: SFTPWrapper, diretorio: string) => Promise<T>) {
  const { diretorio, digest, ...cfg } = configurar(env);
  const cliente = new Client();
  let tempo: NodeJS.Timeout | undefined;
  try {
    return await new Promise<T>((resolve, reject) => {
      tempo = setTimeout(() => {
        reject(new Error("Tempo limite da operação SFTP excedido."));
        cliente.destroy();
      }, TIMEOUT);
      cliente.on("error", reject);
      cliente.once("close", () => reject(new Error("Conexão SFTP encerrada.")));
      cliente.once("ready", () => {
        chamada<SFTPWrapper>((responder) => cliente.sftp(responder)).then(async (sftp) => {
          const real = await chamada<string>((responder) => sftp.realpath(diretorio, responder));
          const stats = await chamada<Stats>((responder) => sftp.lstat(diretorio, responder));
          if (real !== diretorio || !stats.isDirectory()) throw new Error("Diretório SFTP inválido.");
          return acao(sftp, diretorio);
        }).then(resolve, reject);
      });
      cliente.connect({
        ...cfg,
        readyTimeout: 8_000,
        hostVerifier: (key: Buffer) => timingSafeEqual(createHash("sha256").update(key).digest(), digest),
      });
    });
  } finally {
    clearTimeout(tempo);
    cliente.destroy();
  }
}

function ausente(erro: unknown) {
  return !!erro && typeof erro === "object" && "code" in erro && erro.code === 2;
}

async function atributos(sftp: SFTPWrapper, caminho: string) {
  try {
    const info = await chamada<Stats>((responder) => sftp.lstat(caminho, responder));
    if (!info.isFile()) throw new Error("Objeto SFTP não é um arquivo regular.");
    return info;
  } catch (erro) {
    if (ausente(erro)) return null;
    throw erro;
  }
}

export const arquivoSftp = {
  async gravarTemporario(id: string, bytes: Buffer, env: Ambiente = process.env) {
    const arquivo = nome(id, "temporario");
    if (bytes.length < 1 || bytes.length > TAMANHO_MAXIMO) throw new Error("Tamanho de arquivo inválido.");
    await operar(env, (sftp, diretorio) => chamada<void>((responder) =>
      sftp.writeFile(`${diretorio}/${arquivo}`, bytes, { flag: "wx", mode: 0o600 }, responder)
    ));
  },

  async promover(id: string, env: Ambiente = process.env) {
    const temporario = nome(id, "temporario");
    const final = nome(id, "final");
    await operar(env, async (sftp, diretorio) => {
      const origem = `${diretorio}/${temporario}`;
      if (!await atributos(sftp, origem)) throw new Error("Arquivo temporário SFTP ausente.");
      await chamada<void>((responder) => sftp.rename(origem, `${diretorio}/${final}`, responder));
    });
  },

  async tamanho(id: string, variante: Variante, env: Ambiente = process.env) {
    const arquivo = nome(id, variante);
    return operar(env, async (sftp, diretorio) =>
      (await atributos(sftp, `${diretorio}/${arquivo}`))?.size ?? null
    );
  },

  async ler(id: string, tamanhoEsperado: number, env: Ambiente = process.env, variante: Variante = "final") {
    const arquivo = nome(id, variante);
    return operar(env, async (sftp, diretorio) => {
      const caminho = `${diretorio}/${arquivo}`;
      const info = await atributos(sftp, caminho);
      if (!info || info.size !== tamanhoEsperado || info.size < 1 || info.size > TAMANHO_MAXIMO) {
        throw new Error("Tamanho do arquivo SFTP divergente.");
      }
      const bytes = await chamada<Buffer>((responder) => sftp.readFile(caminho, responder));
      if (bytes.length !== tamanhoEsperado) throw new Error("Tamanho do arquivo SFTP divergente.");
      return bytes;
    });
  },

  async excluir(id: string, variante: Variante, env: Ambiente = process.env) {
    const arquivo = nome(id, variante);
    await operar(env, async (sftp, diretorio) => {
      try {
        await chamada<void>((responder) => sftp.unlink(`${diretorio}/${arquivo}`, responder));
      } catch (erro) {
        if (!ausente(erro)) throw erro;
      }
    });
  },
};
