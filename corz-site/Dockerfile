# ============================================================
# Imagem de produção do site CORZ
#
# O alvo operacoes executa comandos administrativos. O alvo producao
# contém o standalone usado pelo serviço web.
# ============================================================

# ---------- 1. Dependências ---------------------------------
FROM node:24-alpine AS dependencias
WORKDIR /app

# libc6-compat: o binário nativo do Argon2 espera glibc, e o Alpine usa musl.
RUN apk add --no-cache libc6-compat

COPY package.json package-lock.json ./
RUN npm ci

# ---------- Operações administrativas -----------------------
FROM dependencias AS operacoes
ENV NEXT_TELEMETRY_DISABLED=1
ENV MIDIA_DIRETORIO=/app/midia
RUN rm -rf node_modules/@playwright node_modules/playwright* node_modules/eslint* node_modules/@typescript-eslint \
  && mkdir -p /app/midia && chown node:node /app/midia
COPY --chown=node:node . .
USER node
CMD ["npm", "run", "db:migrar"]

# ---------- 2. Build ----------------------------------------
FROM node:24-alpine AS construcao
WORKDIR /app
RUN apk add --no-cache libc6-compat

COPY --from=dependencias /app/node_modules ./node_modules
COPY . .

# Variáveis NEXT_PUBLIC_* são embutidas no bundle durante o build, então
# precisam existir aqui — não basta defini-las só na hora de rodar.
ARG NEXT_PUBLIC_SITE_URL=https://corz.com.br
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

RUN npm run build


# ---------- 3. Execução -------------------------------------
FROM node:24-alpine AS producao
WORKDIR /app

RUN apk add --no-cache libc6-compat curl

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV MIDIA_DIRETORIO=/app/midia

# Usuário sem privilégios. Se alguém escapar do processo Node, cai num
# usuário que não pode escrever em lugar nenhum de interesse.
RUN mkdir -p /app/midia && chown node:node /app/midia

COPY --from=construcao /app/public ./public
COPY --from=construcao --chown=node:node /app/.next/standalone ./
COPY --from=construcao --chown=node:node /app/.next/static ./.next/static
COPY --from=construcao /app/drizzle ./drizzle
COPY --from=construcao /app/scripts/migrar-implantacao.mjs ./scripts/migrar-implantacao.mjs
COPY --from=dependencias /app/node_modules/drizzle-orm ./node_modules/drizzle-orm
COPY --from=dependencias /app/node_modules/postgres ./node_modules/postgres

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/api/saude || exit 1

CMD ["sh", "-ec", "if [ \"$CORZ_MIGRAR_AO_INICIAR\" = 1 ]; then node scripts/migrar-implantacao.mjs; fi; exec node server.js"]
