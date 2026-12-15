# Implantação do ecossistema CORZ

## Verificação local

Use Node 24 e rode os comandos a partir de `corz-site`. Os cinco ZIPs de referência ficam fora do contexto do Docker.

```sh
npm ci
npm run lint
npx tsc --noEmit
npm run test:unit
npm run build
npm audit --omit=dev
```

Na base importada, o ESLint registrou 14 avisos de variáveis e imports não usados em componentes públicos. A imagem web antiga retornava `drizzle-kit: not found` ao tentar migrar um banco vazio. A imagem de operações inclui as dependências do Drizzle e os scripts de manutenção. Na primeira atualização de dependências, a auditoria do lockfile de produção caiu de seis alertas para zero.

### Serviços descartáveis

```sh
docker run --rm -d --name corz-pg-teste \
  -p 127.0.0.1:55432:5432 -e POSTGRES_USER=corz_teste \
  -e POSTGRES_PASSWORD=corz_local_teste -e POSTGRES_DB=corz_teste postgres:16-alpine
docker exec corz-pg-teste pg_isready -U corz_teste -d corz_teste
docker run --rm -d --name corz-mailpit-teste \
  -p 127.0.0.1:51025:1025 -p 127.0.0.1:58025:8025 axllent/mailpit
docker build -t corz-sftp-teste tests/fixtures/sftp
docker run --rm -d --name corz-sftp-teste -p 127.0.0.1:52222:2222 corz-sftp-teste

export CORZ_TESTE_DATABASE_URL=postgresql://corz_teste:corz_local_teste@127.0.0.1:55432/corz_teste
export CORZ_TESTE_SMTP_PORTA=51025 CORZ_TESTE_MAILPIT_URL=http://127.0.0.1:58025
export CORZ_TESTE_SFTP_PORTA=52222 CORZ_TESTE_SFTP_USUARIO=corzteste CORZ_TESTE_SFTP_DIRETORIO=/curriculos
export CORZ_TESTE_SFTP_CHAVE_PRIVADA_BASE64="$(docker exec corz-sftp-teste base64 -w 0 /tmp/corz_id)"
export CORZ_TESTE_SFTP_HOST_FINGERPRINT="$(docker exec corz-sftp-teste ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub | cut -d ' ' -f 2)"

DATABASE_URL="$CORZ_TESTE_DATABASE_URL" npm run db:migrar
npx playwright install chromium
CORZ_TESTE_STANDALONE=1 npm run test:integration
CORZ_TESTE_E2E_STANDALONE=1 npm run test:e2e
```

Em PowerShell, defina as mesmas variáveis com `$env:NOME = 'valor'` e use `$env:DATABASE_URL = $env:CORZ_TESTE_DATABASE_URL` antes da migração. A bateria exige usuário e banco terminados em `_teste` por loopback. A integração do Salesforce usa um servidor HTTP simulado local. O Playwright inicia o aplicativo em `127.0.0.1:3015` e usa `lp.localhost` para a landing. Bio e cartões são testados no próprio `127.0.0.1:3015`. As opções de standalone reutilizam o mesmo artefato gerado por `npm run build`.

## Serviços no EasyPanel

1. Crie um PostgreSQL persistente na rede privada do projeto. Use um banco separado para homologação e outro para produção.
2. Prepare as duas imagens a partir do mesmo commit. No EasyPanel, selecione a branch de homologação, o builder Dockerfile e o caminho de build que contém `package.json` e `Dockerfile`. Na branch publicada de `luighirodrigues/corz-site`, esse caminho é `/`. O último alvo, `producao`, escuta na porta interna 3000. O alvo `operacoes` é executado sob demanda na mesma rede privada.
3. Monte o mesmo volume persistente em `/app/midia` nas duas imagens. O usuário `node` tem UID 1000. Preserve a propriedade e as permissões na restauração.
4. Configure TLS no proxy do EasyPanel e associe os três domínios do ambiente ao App (`corz.com.br`, `lp.corz.com.br` e `painel.corz.com.br`). O proxy deve preservar o `Host` público, substituir os cabeçalhos de encaminhamento recebidos e manter o PostgreSQL e o Node na rede privada. Ajuste `CORZ_PROXIES_CONFIAVEIS` à quantidade de proxies confiáveis da implantação.
5. Injete as variáveis de `.env.producao.exemplo`. A URL em `DATABASE_URL` aponta para o PostgreSQL interno. Defina `CORZ_AMBIENTE=homologacao` e as três `CORZ_ORIGEM_*` de teste (`SITE`, `LANDING` e `PAINEL`). Em `CORZ_ORIGEM_PAINEL`, use o host HTTPS dedicado ao painel, diferente dos demais. Ao promover a mesma imagem, use `CORZ_AMBIENTE=producao` e as origens oficiais. O proxy aplica a política de indexação em execução.
6. Antes de subir o App pela primeira vez, rode a migração, a carga inicial e a criação da conta administrativa. O primeiro acesso exige a configuração de 2FA.

```sh
docker build --target operacoes -t corz-operacoes:versao .
docker build --target producao -t corz-web:versao .

# Execute dentro do alvo operacoes, com DATABASE_URL e o volume configurados.
npm run db:migrar
npm run semear
npm run usuario -- criar "Nome do administrador" admin@corz.com.br admin
```

A imagem pode ser construída sem credenciais externas. O teste de prontidão do App consulta `http://127.0.0.1:3000/api/saude`; a resposta esperada é HTTP 200 com `banco: "ok"`. Ao atualizar, aplique as migrações antes de trocar a imagem web. O Compose local fornece PostgreSQL, imagens e a rede para verificações. A opção Caddy fica no perfil `caddy` para instalações que o utilizem.

No EasyPanel de homologação, `CORZ_MIGRAR_AO_INICIAR=1` permite aplicar as migrações pendentes com a imagem web. O processo só inicia o servidor após a conclusão da migração. Em produção, a rotina padrão usa o alvo `operacoes`.

Depois do deploy, confira em HTTPS que `/admin/login` abre no host do painel e retorna 404 no host institucional. Verifique também que o IP apresentado na auditoria corresponde ao cliente através do proxy do EasyPanel.

Confira ainda que `https://corz.com.br/bio` e `https://corz.com.br/me/<slug>` abrem com `X-Robots-Tag: noindex`, e que `bio.corz.com.br` e `me.corz.com.br` não estão mais associados ao App.

### Integrações

- **SFTP.** Configure uma conta restrita a um diretório dedicado aos currículos, com escrita para o usuário da aplicação. Defina o caminho absoluto remoto, a chave privada em Base64 e a impressão digital `SHA256:...` da chave do servidor obtida por um canal confiável. Inclua a senha da chave quando existir.
- **SMTP.** Configure uma conta com TLS para convites, recuperação, materiais, chamados e avisos. Em **Integrações**, informe os destinatários de candidatura, incluindo o RH, antes de ativar o envio. Por padrão os avisos de novas candidaturas começam desativados. O RH precisa de usuário com permissão de currículos para abrir os registros.
- **Salesforce.** Use o My Domain e OAuth Client Credentials da organização do ambiente. Crie no objeto Lead um campo de texto de pelo menos 36 caracteres com os atributos **External ID** e **Unique**, e use seu nome de API em `SALESFORCE_EXTERNAL_ID`. O usuário de integração precisa consultar a descrição de Lead e criar ou atualizar os campos mapeados pelo painel. Rode **Testar conexão** em homologação e de novo em produção antes de habilitar o envio automático. [Referência do upsert por External ID](https://developer.salesforce.com/docs/platform/api-rest/guide/resources-sobject-upsert-patch.html)

### Agendamento

No EasyPanel, agende os dois endpoints no host institucional a cada cinco minutos. Envie `Authorization: Bearer <CRON_SEGREDO>` no cabeçalho e monitore os códigos e os resultados da execução.

| Método e caminho | Trabalho |
| --- | --- |
| `GET /api/cron/publicar` | Publica artigos agendados e atualiza a vitrine |
| `POST /api/cron/notificacoes` | Processa a fila SMTP, retoma pendências de currículos, aplica retenção e processa os leads do Salesforce |

### Checklist por e-mail

A landing de `lp.corz.com.br` grava o lead e a notificação de envio na mesma transação. O PDF não é mais servido por URL pública: fica em `src/conteudo/anexos/corz-checklist-ciberseguranca.pdf`, entra no standalone pelo `postbuild` no mesmo caminho relativo e é lido pelo servidor com `readFile` no momento do envio. A URL antiga `/checklist/corz-checklist-ciberseguranca.pdf` responde 404 na landing e no site; a capa continua em `public/lp/capa-checklist.jpg`.

O envio usa o mesmo SMTP dos demais avisos:

```sh
SMTP_HOST=smtp.seuprovedor.com.br
SMTP_PORT=587
SMTP_USUARIO=nao-responda@corz.com.br
SMTP_SENHA=
SMTP_DE="CORZ Site <nao-responda@corz.com.br>"
```

A confirmação na tela significa que a notificação foi registrada na fila. O estado `enviado` em `notificacoes` significa que o SMTP aceitou a mensagem; a entrega na caixa de entrada ainda depende do servidor do destinatário. O agendador existente chama `POST /api/cron/notificacoes` a cada cinco minutos. Além das pendências comuns, ele retoma somente notificações com chave `checklist:<id-do-lead>` em estado `falhou`, com menos de três tentativas e última tentativa há pelo menos cinco minutos. As regras de retentativa das demais notificações não mudaram.

Depois de três falhas, a notificação fica terminal. Corrigido o SMTP, um operador com acesso ao banco reabre a linha sem zerar o contador de tentativas:

```sql
UPDATE notificacoes
SET estado = 'pendente'
WHERE chave = 'checklist:<id-do-lead>'
  AND estado = 'falhou'
RETURNING chave;
```

O `RETURNING chave` confirma que a linha foi reaberta; o agendador faz a próxima tentativa na execução seguinte. Localize o `id-do-lead` em `leads` pelo e-mail informado. A chave é exatamente `checklist:` seguido do id do lead.

## Backup, restauração e publicação

Mantenha backups do PostgreSQL, do volume de mídia, do diretório privado SFTP e das chaves de configuração que permitem ler os dados. Em homologação, restaure os três armazenamentos do mesmo ponto da operação. Confira um material privado com o link temporário e um currículo com a referência SFTP original. Simule o retorno com uma imagem anterior compatível com o esquema. Quando o esquema exigir retorno, restaure em conjunto os três armazenamentos e a imagem correspondente.

Homologue em HTTPS com os seis cargos, incluindo teste SMTP com os avisos de candidatura ligados e desligados, Salesforce e o checklist recebido como anexo em uma caixa autorizada. Confirme que a URL antiga do PDF responde 404 e que o PDF anexado abre normalmente. Após aceite, DNS, TLS e segredos confirmados, promova uma única imagem web. Verifique saúde, sessão, publicação, formulários, bio, cartões e currículos no ambiente publicado.
