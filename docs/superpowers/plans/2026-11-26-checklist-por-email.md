# Plano de implementação do checklist por e-mail

> Execute as etapas em ordem e use a skill Superpowers de execução de planos se o trabalho for retomado por outro agente.

**Objetivo** — Enviar o checklist de cibersegurança em PDF ao endereço informado na landing page, assim que o lead e o pedido de envio forem gravados.

**Arquitetura** — A landing continua enviando o formulário a `POST /api/leads`. A API grava o lead e a mensagem na mesma transação PostgreSQL. A fila existente envia o anexo via Nodemailer com o SMTP da CORZ e permite retentar falhas temporárias.

**Tecnologias** — Next.js, TypeScript, PostgreSQL, Drizzle, Nodemailer, Playwright e Mailpit.

## Escopo e texto

O usuário recebe o PDF **como anexo**, sem abrir um link de download. O endereço é o campo “E-mail de trabalho” da landing. O aviso interno da CORZ e o registro com aceite, origem e UTMs seguem o fluxo atual. Os materiais do blog e do catálogo ficam fora desta mudança.

| Onde | Texto |
| --- | --- |
| Título da landing | Receba o checklist de cibersegurança CORZ para sua empresa. |
| Botão | Receba o checklist |
| Durante o envio | Enviando solicitação… |
| Confirmação | Confira seu e-mail |
| Texto da confirmação | Recebemos sua solicitação e vamos enviar o checklist para **[e-mail informado]**. Se não encontrar a mensagem em alguns minutos, confira a pasta de spam. |
| Assunto do e-mail | Seu checklist de cibersegurança CORZ |
| Corpo do e-mail | Olá, [nome]! O checklist de cibersegurança CORZ para sua empresa está em anexo. Use-o para avaliar as sete áreas que ajudam a proteger a sua operação. Equipe CORZ |
| Nome do anexo | `corz-checklist-ciberseguranca.pdf` |

A confirmação corresponde ao registro na fila. O status interno `enviado` significa que o SMTP aceitou a mensagem. A entrega na caixa de entrada também depende do servidor do destinatário.

## 1. Disponibilizar o PDF ao servidor

- [ ] Mover `corz-site/public/checklist/corz-checklist-ciberseguranca.pdf` para `corz-site/src/conteudo/anexos/corz-checklist-ciberseguranca.pdf`. A cópia atual já é idêntica ao PDF enviado pelo usuário. Ambos têm SHA-256 `BB5F8025F2BBD5680C2DB8EAA014853791FBDD46D7EE585F5693A755F27D8116`. Manter a capa em `public/lp/capa-checklist.jpg`.
- [ ] Em `corz-site/scripts/preparar-standalone.mjs`, copiar o arquivo para o mesmo caminho relativo dentro de `.next/standalone` e falhar o build se o PDF estiver ausente. O Dockerfile de produção já copia o standalone inteiro. Ler no servidor a partir de `process.cwd()`, como faz o processo de build, e validar com o servidor iniciado a partir do diretório standalone.
- [ ] Em `corz-site/src/lib/dominios.ts`, tirar a exceção que permite o PDF público na landing e remover as referências à constante `PDF_CHECKLIST` em conjunto com a troca da API. Atualizar `corz-site/tests/unit/dominios.test.ts`, `corz-site/tests/integration/dominios.test.ts` e `corz-site/tests/e2e/leads.spec.ts` para verificar que a URL antiga responde 404 na landing e no site. Manter o teste de acesso à capa.

## 2. Gravar a entrega junto com o lead

- [ ] Em `corz-site/tests/integration/checklist.test.ts`, estender o teste de concorrência para verificar um lead e uma notificação para a mesma chave. Cobrir também a mesma chave com dados diferentes, sem alteração de destinatário. Limpar as notificações de teste junto com os respectivos leads.
- [ ] Em `corz-site/src/lib/checklist.ts`, mover a inserção e a leitura por idempotência para dentro de `db.transaction`. Depois de resolver o lead novo ou localizar um lead com o mesmo resumo, chamar `enfileirarAviso(tx, chave, aviso)`. A chave da notificação é `checklist:${lead.id}`; o `onConflictDoNothing` da fila mantém a mesma mensagem em reenvios. Retornar conflito antes de enfileirar quando o resumo divergir. Uma requisição repetida de antes da mudança pode enfileirar o envio se corresponder ao mesmo lead. Não haverá disparo em lote para a base histórica.
- [ ] A notificação persistida recebe `para: dados.email`, assunto e corpo definidos acima, `campos: []` e `anexoEstatico: "checklist-ciberseguranca"`. Em `corz-site/src/lib/email.ts`, acrescentar o identificador opcional ao tipo `Aviso`. Resolver esse identificador dentro de `enviarAviso` com `readFile` no caminho fixo, dentro do tratamento de erro que devolve `false`. Anexar os bytes com MIME `application/pdf`, preservando o suporte existente a `anexos`. O JSON da fila guarda o identificador e o destinatário. Os bytes ficam no arquivo da aplicação.
- [ ] Em `corz-site/src/lib/leads.ts`, incluir `checklist:${id}` na limpeza de notificações quando o lead expirar, junto das chaves de materiais. Cobrir a remoção da cópia do endereço guardada na fila em teste de integração.

## 3. Trocar o contrato e tratar falhas

- [ ] Em `corz-site/src/app/api/leads/route.ts`, preservar as verificações de host, origem, frequência, aceite e idempotência. Manter a rejeição 422 de formulários com o campo antispam `site` preenchido, como já exige `esquemaLeadChecklist`. Depois de gravar, usar `after(() => processarAviso(enviarAviso, chaveDaNotificacao))`, conforme o padrão das rotas de chamados e candidaturas. Manter o aviso interno para lead novo, em uma tarefa pós-resposta separada do envio ao visitante. Devolver 503 se a transação falhar ou 409 se houver conflito de chave.

  ```ts
  return respostaJson({ ok: true, entrega: "email" }, 202);
  ```

- [ ] Em `corz-site/src/lib/notificacoes.ts`, permitir que o processamento periódico volte a selecionar somente as notificações `checklist:` em estado `falhou`, com menos de três tentativas e a última tentativa há pelo menos cinco minutos. A seleção usa a mesma transação e o mesmo `FOR UPDATE SKIP LOCKED` das pendências. O primeiro envio continua imediato via `after`, e o agendador existente chama `POST /api/cron/notificacoes` a cada cinco minutos. Preservar as regras de retentativa das outras notificações.
- [ ] Em `corz-site/tests/integration/notificacoes.test.ts`, testar a falha inicial, o intervalo mínimo, a recuperação na tentativa seguinte e a terceira falha terminal. Cobrir duas execuções concorrentes, como já faz a suíte. A chave única e a reserva evitam duplicatas em reenvios comuns. Se o processo cair entre a aceitação pelo SMTP e a gravação de `enviado`, um reprocessamento ainda pode repetir a mensagem.

## 4. Atualizar a experiência da landing

- [ ] Em `corz-site/tests/unit/landing.test.ts`, trocar o contrato esperado para `202` com `ok: true` e `entrega: "email"`. Cobrir resposta inválida, contrato antigo de download e falha da API.
- [ ] Em `corz-site/src/app/(externos)/checklist/captura.ts`, reconhecer apenas o novo contrato de sucesso. Em `formulario.tsx`, usar estado de confirmação com o endereço submetido, retirar a âncora e o clique automático do PDF, manter o evento `gerar_lead` após o aceite da API e exibir o convite para diagnóstico abaixo da confirmação.
- [ ] Preservar os campos quando a API falhar. Reutilizar o mesmo UUID ao tentar com os mesmos dados, inclusive se a resposta original se perder. Gerar outro UUID se a pessoa corrigir o e-mail ou outros campos antes de tentar de novo. Mostrar “Não foi possível registrar sua solicitação. Tente novamente em instantes.” se a API não confirmar e um texto específico para o limite de frequência.
- [ ] Em `corz-site/tests/e2e/leads.spec.ts`, usar o novo título para localizar o formulário. Verificar a validação do aceite, a preservação dos campos, o UUID reutilizado, a confirmação com o destinatário e zero downloads no navegador. No Mailpit, buscar pelo destinatário de teste, validar o assunto e o nome do anexo, comparar os bytes com o PDF e checar que a repetição produz uma única mensagem. Manter a verificação de que o lead e seu aceite foram gravados uma vez.

## 5. Validar e publicar

- [ ] A partir de `corz-site`, executar `npm run test:unit`, `npm run test:integration`, `npx playwright test tests/e2e/leads.spec.ts` e `npm run build`. Usar o PostgreSQL descartável e o Mailpit descritos em `corz-site/IMPLANTACAO.md`. As suítes devem passar e o teste de e-mail deve rodar com SMTP local configurado.
- [ ] Inspecionar o standalone gerado e testar o fluxo nele. Verificar a presença do PDF privado no artefato, a URL antiga retornando 404 e o PDF recebido abrindo normalmente. Atualizar `corz-site/IMPLANTACAO.md` para documentar o SMTP existente (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USUARIO`, `SMTP_SENHA`, `SMTP_DE`), o agendador e as retentativas.
- [ ] Documentar a recuperação operacional após três falhas. Depois de corrigir o SMTP, um operador com acesso ao banco pode mudar para `pendente` a linha em `notificacoes` com a chave exata `checklist:${id}` e estado `falhou`. Uma atualização parametrizada com `RETURNING chave` confirma a reabertura e deixa a próxima execução para o agendador existente. Preservar o contador de tentativas e verificar que a notificação termina como `enviado`.
- [ ] Em homologação, validar SMTP e remetente com uma caixa de teste autorizada. Conferir a saúde do agendador e o registro de falhas terminais antes de promover a imagem. Na troca de versão, parar o consumidor antigo da fila antes de aceitar novos envios na versão nova. Para reversão, pausar a entrada de novos pedidos na landing e resolver as entregas pendentes com a versão nova antes de reativar a anterior. O consumidor antigo não reconhece o identificador de anexo e poderia marcar uma mensagem sem PDF como enviada.
