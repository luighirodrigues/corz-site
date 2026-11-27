import { resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { validarBancoDeTeste } from "./tests/integration/banco-teste";

const databaseUrl = validarBancoDeTeste(process.env.CORZ_TESTE_DATABASE_URL);
const baseURL = "http://127.0.0.1:3015";
const smtp = process.env.CORZ_TESTE_SMTP_PORTA;
const portaSftp = process.env.CORZ_TESTE_SFTP_PORTA;
const portaOmnisystem = process.env.CORZ_TESTE_OMNISYSTEM_PORTA;
const standalone = process.env.CORZ_TESTE_E2E_STANDALONE === "1";

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  use: { ...devices["Desktop Chrome"], baseURL, trace: "retain-on-failure" },
  webServer: {
    command: standalone ? "node .next/standalone/server.js" : "npm run dev -- --hostname 127.0.0.1 --port 3015",
    url: `${baseURL}/api/saude`,
    env: {
      DATABASE_URL: databaseUrl,
      HOSTNAME: "127.0.0.1",
      PORT: "3015",
      CORZ_AMBIENTE: "teste",
      CORZ_ORIGEM_LANDING: "http://lp.localhost:3015",
      CORZ_ORIGEM_BIO: "http://bio.localhost:3015",
      CORZ_ORIGEM_CARTOES: "http://me.localhost:3015",
      CIFRA_SEGREDO: Buffer.alloc(32, 7).toString("base64"),
      CRON_SEGREDO: "credencial-de-cron-apenas-dos-testes",
      MIDIA_DIRETORIO: resolve("var/midia-teste"),
      SMTP_HOST: smtp ? "127.0.0.1" : "",
      SMTP_PORT: smtp ?? "",
      SMTP_USUARIO: "",
      SMTP_SENHA: "",
      EMAIL_DESTINO: "site@example.test",
      EMAIL_LEADS: "leads@example.test",
      EMAIL_CHAMADOS: "suporte@example.test",
      OMNISYSTEM_BASE_URL: portaOmnisystem ? `http://127.0.0.1:${portaOmnisystem}` : "",
      OMNISYSTEM_API_TOKEN: portaOmnisystem ? "token-apenas-do-teste" : "",
      SFTP_HOST: portaSftp ? "127.0.0.1" : "",
      SFTP_PORTA: portaSftp ?? "",
      SFTP_USUARIO: process.env.CORZ_TESTE_SFTP_USUARIO ?? "",
      SFTP_DIRETORIO: process.env.CORZ_TESTE_SFTP_DIRETORIO ?? "",
      SFTP_CHAVE_PRIVADA_BASE64: process.env.CORZ_TESTE_SFTP_CHAVE_PRIVADA_BASE64 ?? "",
      SFTP_HOST_FINGERPRINT: process.env.CORZ_TESTE_SFTP_HOST_FINGERPRINT ?? "",
      SFTP_CHAVE_SENHA: "",
      NEXT_TELEMETRY_DISABLED: "1",
    },
    timeout: 120_000,
  },
});
