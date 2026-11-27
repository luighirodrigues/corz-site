/**
 * Constantes compartilhadas entre o middleware (runtime de borda) e o
 * servidor Node.
 *
 * Ficam separadas de propósito: o middleware roda na borda, onde não
 * existe módulo nativo. Importar `lib/auth` ali arrastaria o Argon2
 * junto e quebraria o build.
 */

export const NOME_COOKIE = "corz_sessao";
export const NOME_CSRF = "corz_csrf";
export const NOME_COOKIE_SEGURO = "__Host-corz_sessao";
export const NOME_CSRF_SEGURO = "__Host-corz_csrf";

/** 8 horas de inatividade encerram a sessão. */
export const OCIOSIDADE_MS = 8 * 60 * 60 * 1000;

/** 7 dias é o teto absoluto, mesmo com uso contínuo. */
export const VIDA_MAXIMA_MS = 7 * 24 * 60 * 60 * 1000;
