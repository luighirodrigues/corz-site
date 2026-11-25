# Plano de implementação do ecossistema CORZ

> Para execução em etapas, usar `superpowers:executing-plans`. Se a execução for delegada, usar `superpowers:subagent-driven-development`. As caixas registram o progresso por etapa.

**Objetivo.** Entregar de uma vez no EasyPanel o site institucional com o painel completo, o link da bio editável, os cartões digitais, a landing integrada e os currículos armazenados via SFTP.

**Arquitetura.** Um aplicativo Next.js atende os domínios públicos e o painel. Um PostgreSQL por ambiente concentra os dados de todos os módulos. Os currículos ficam em armazenamento privado acessado pelo servidor via SFTP, com seus metadados e estado no PostgreSQL.

**Tecnologias.** Node.js 24, Next.js App Router, TypeScript, Drizzle, PostgreSQL, SFTP, Docker, Playwright e EasyPanel.

## Escopo aprovado

- `corz.com.br` serve o site institucional. O painel completo do ZIP 04 é a referência para um módulo administrativo novo servido em `corz.com.br/admin`. A implementação substitui integralmente o painel básico, incluindo telas, componentes administrativos, login, sessões, permissões e APIs administrativas. Site público, blog público e formulários são a base para a integração com o novo painel.
- `bio.corz.com.br` mostra a versão publicada pelo módulo Link da bio. `me.corz.com.br/<slug>` serve o cartão individual. `lp.corz.com.br` registra leads no mesmo banco e os mostra no painel.
- O formulário da landing é exigido para iniciar o download por ela. A URL direta do PDF do checklist continua pública com `noindex`.
- O aviso de candidatura por e-mail pode ser ligado e desligado no painel. Quando ligado, a lista de destinatários inclui o RH. A candidatura e o arquivo no SFTP são gravados em ambos os modos.
- O painel inclui usuários, cargos, segurança, auditoria, blog, materiais, leads, Salesforce, chamados, currículos, bio e cartões.
- O projeto novo parte de banco vazio. A carga inicial importa conteúdo aprovado do pacote. Não há transição entre dois painéis em produção.
- Os marcos abaixo servem à homologação. A publicação é única, depois do aceite de todos os módulos.

## Origem e organização

O workspace contém o RAR. Extraia os cinco ZIPs para uma pasta de referência e use a pasta `corz-site` do ZIP 01 como raiz do aplicativo. O ZIP 02 fornece o conteúdo e visual da bio, o 03 fornece sete cartões e um modelo, o 04 contém o protótipo e a matriz de permissões, e o 05 contém a landing e o PDF. Consulte o `LEIA-ME.md` geral e os guias de cada ZIP. Os caminhos de implementação abaixo são relativos à raiz `corz-site`, salvo este plano.

| Responsabilidade | Arquivos e diretórios |
|---|---|
| Conexão, esquema e histórico SQL | `src/db/index.ts`, `src/db/esquema.ts`, `drizzle/`, `drizzle.config.ts` |
| Operação e implantação | `Dockerfile`, `docker-compose.yml`, `.env.example`, `.env.producao.exemplo`, `IMPLANTACAO.md`, `scripts/` |
| Sessão, permissões e auditoria | Novo `src/lib/admin/`, novas implementações em `src/app/api/admin/sessao/route.ts` e `src/app/api/admin/2fa/route.ts`, novo layout em `src/app/admin/` e novos componentes em `src/components/admin/`. |
| Módulos | Regras de domínio em `src/lib/<modulo>.ts`, novas telas em `src/app/admin/(painel)/<modulo>/` e novas ações em `src/app/api/admin/<modulo>/`. As rotas e os componentes públicos são integrados conforme indicado nas etapas. |
| Domínios públicos | `src/proxy.ts`, `next.config.ts`, novas páginas em `src/app/(externos)/` |
| Verificação | `tests/unit/`, `tests/integration/`, `tests/e2e/`, `playwright.config.ts` |

## 1. Preparar o aplicativo e o banco

- [x] Extrair e versionar a base do site. Guardar os ZIPs de referência fora do contexto de build. Registrar Node 24 e os comandos reproduzíveis em `IMPLANTACAO.md`.
- [x] Executar `npm ci`, `npm run lint`, `npx tsc --noEmit` e `npm run build`. Registrar avisos já existentes. Revisar os alertas do lockfile de produção e verificar novamente as rotas afetadas após atualizar dependências.
- [x] Criar PostgreSQL descartável para integração. Subir o esquema a partir de `drizzle/` com `npm run db:migrar`. Cada módulo entrega sua própria migration e usa a conexão de `src/db/index.ts`.
- [x] Reproduzir o problema do Docker com um banco vazio. Adicionar um alvo de operações no `Dockerfile` com o código e as dependências completas para rodar `npm run db:migrar`, `npm run semear` e `npm run usuario`. A imagem web continua usando o servidor standalone.
- [x] Executar a migração via imagem de operações duas vezes e subir a imagem web. O segundo comando de migração termina sem reaplicar alterações. `GET /api/saude` retorna 200 com o banco disponível. Validar a criação da primeira conta no novo painel na etapa 2.
- [x] Adicionar `test:unit`, `test:integration` e `test:e2e` a `package.json`. Usar banco, SMTP, Salesforce e SFTP de teste nos fluxos automatizados. Configurar o runner de integração para rejeitar conexão a um banco fora do ambiente de teste.

## 2. Substituir acesso, permissões e estrutura do painel

- [x] Remover as implementações legadas de `src/app/admin/`, `src/app/api/admin/`, `src/components/admin/` e os serviços exclusivos do painel anterior. Recriar as rotas necessárias a partir do protótipo do ZIP 04. Atualizar referências do site e tarefas internas ao novo módulo.
- [x] Escrever `tests/unit/permissoes.test.ts` a partir da matriz do ZIP 04. Cobrir agência com leitura de leads e sem exportação/envio ao Salesforce, conteúdo com edição de materiais, suporte sem acesso a currículos e administração de usuários exclusiva do administrador.
- [x] Criar o modelo de cargos e permissões no esquema e centralizar a verificação em `src/lib/admin/permissoes.ts`. Aplicar as regras a páginas, consultas e mutações. Adotar inicialmente edição da bio por Conteúdo, Gerente e Administrador, e gestão de cartões por Gerente e Administrador.
- [x] Implementar autenticação, sessões, CSRF, convite, recuperação de senha e 2FA obrigatório no novo módulo. Restringir o primeiro login ao cadastro do segundo fator. Expirar tokens usados, revogar sessões nas mudanças relevantes e proteger o último administrador ativo.
- [x] Integrar `usuarios`, `cargos` e `seguranca` à nova estrutura em `src/app/admin/(painel)/`. Criar ações administrativas sob `src/app/api/admin/` e registrar eventos de conta, cargo e sessão na auditoria. Manter a função de criação inicial também no script de operações.
- [x] Implementar convite com validade de 48 horas, configurações persistidas para duração da sessão, bloqueio de login e retenção de leads e currículos. Exibir sessões ativas com revogação e uma tela de auditoria com filtros e exportação para administradores.
- [x] Portar layout e navegação do protótipo para componentes React. Usar permissões também para montar o menu. Configurar `noindex` e `no-store` para o painel e respostas administrativas.
- [x] Preparar a estrutura da página inicial em `src/app/admin/(painel)/page.tsx` com as permissões da sessão. Ligar os indicadores aos dados reais na etapa 9, depois da implementação dos módulos.
- [x] Em `tests/e2e/admin.spec.ts`, criar a primeira conta com o novo comando, abrir o painel do ZIP 04 em `/admin` e verificar convite expirado, cadastro de 2FA, bloqueio de login, revogação e auditoria. Verificar que a API recusa acesso direto a operações de outro cargo e que rotas administrativas antigas sem equivalente retornam 404.

## 3. Definir roteamento público e armazenamento

- [x] Configurar encaminhamento interno por hostname em `src/proxy.ts`, com origens aprovadas por ambiente e validação pela borda. Os hosts da bio, cartões e landing atendem suas páginas e APIs públicas necessárias. O painel fica no host institucional. Domínio e protocolo corretos precisam chegar ao aplicativo pelo proxy.
- [x] Mapear `bio`, `cartoes/[slug]` e `checklist` em `src/app/(externos)/` e impedir acesso indevido às rotas internas de reescrita por outro host. Configurar metadados canônicos, `robots.txt` e cabeçalhos por domínio. Preservar a landing indexável em produção e aplicar `noindex` na bio, nos cartões e seus recursos específicos, e no PDF do checklist. Manter a verificação de saúde de loopback em `127.0.0.1:3000/api/saude` sob a regra de hosts internos.
- [x] Ajustar a decisão de indexação hoje compilada em `next.config.ts` e `src/lib/constantes.ts`. Para promover a mesma imagem entre ambientes, derivar a política de indexação de configuração server-side em execução e do host público validado. Conferir cabeçalhos, metadados, `robots.txt` e sitemap nos dois ambientes, sem confiar em variáveis públicas congeladas no build para essa decisão.
- [x] Criar `src/lib/sftp.ts` para operações server-side com chave privada, verificação da chave do servidor, timeout e caminho restrito a um diretório dedicado. Usar identificadores gerados pela aplicação como nomes remotos.
- [x] Reutilizar `midias` para fotos, capas e arquivos de materiais. Separar metadados de visibilidade e armazenamento das mídias dos arquivos de currículo. Usar um volume persistente para mídia gerenciada pelo painel, com diretórios públicos e privados distintos e backup. O SFTP fica dedicado aos currículos.
- [x] Em `tests/integration/dominios.test.ts` e `tests/integration/sftp.test.ts`, verificar host correto, host desconhecido, bloqueio de `/admin` nos hosts públicos e gravação/leitura/exclusão em servidor SFTP isolado. Testar a mesma imagem com configurações de homologação e produção.

## 4. Implementar blog e materiais

- [x] Implementar o editor do painel completo em `src/app/admin/(painel)/artigos/` e suas ações em `src/app/api/admin/artigos/route.ts`, com revisão, transições autorizadas e material opcional. Integrar a leitura pública em `src/lib/artigos.ts` e ligar a publicação agendada ao novo fluxo editorial. Registrar publicações na auditoria.
- [x] Criar `src/app/admin/(painel)/materiais/`, `src/app/api/admin/materiais/route.ts` e evoluir `src/conteudo/materiais.ts` para ler o cadastro persistido. Permitir gerenciar arquivo, capa, metadados e associação ao artigo. Adicionar o bloco de material no editor e a renderização no ponto escolhido do artigo.
- [x] Criar o catálogo público em `src/app/(site)/materiais/page.tsx`, com listagem dos materiais publicados e acesso ao formulário. Antes de integrar o download, implementar em `src/app/api/leads/route.ts` e `src/lib/validacao.ts` a captura compartilhada com material válido, aceite, dados obrigatórios e persistência do lead que autoriza a emissão do link.
- [x] Adaptar `src/components/blocos/FormularioDownload.tsx` e `MaterialDownload.tsx`. A liberação do material ocorre após gravar o lead. Para materiais restritos do catálogo, emitir link temporário e usar a notificação por e-mail prevista no protótipo. Revisar links públicos antigos que poderiam contornar a proteção dos materiais restritos.
- [x] Em `tests/e2e/conteudo.spec.ts`, publicar um artigo sem material, agendar outro, inserir o bloco com PDF no editor e solicitar o mesmo material pelo catálogo. Verificar a gravação do lead e abrir o link temporário. Arquivo privado e link expirado devem ser recusados.

## 5. Implantar leads, landing e Salesforce

- [x] Evoluir a API pública em `src/app/api/leads/route.ts` e a validação em `src/lib/validacao.ts` para gravar origem, referência ao material, data de aceite e UTM. Criar a nova tela em `src/app/admin/(painel)/leads/page.tsx`, com filtros e detalhe, conforme o ZIP 04. Manter compatibilidade com o formulário institucional.
- [x] Portar o ZIP 05 para `src/app/(externos)/checklist/page.tsx` e reutilizar a lógica de captura de material onde couber. Enviar a submissão pela origem da landing, com chave de idempotência preservada no reenvio. Iniciar o download na interface somente após confirmar a gravação do lead. Em caso de falha, preservar os campos e permitir nova tentativa. Servir o PDF por URL pública com `X-Robots-Tag: noindex`, sem exigir token para acesso direto.
- [x] Criar `src/app/api/admin/leads/exportar/route.ts`. Aplicar permissão de exportação, filtros e fórmulas de planilha tratadas como texto em campos vindos do formulário.
- [x] Criar `src/lib/salesforce.ts`, `src/app/admin/(painel)/integracoes/page.tsx` e `src/app/api/admin/leads/[id]/salesforce/route.ts`. Criar ações administrativas para testar conexão, configurar mapeamento e responsável padrão e editar destinatários dos avisos. Manter segredos nas variáveis do ambiente.
- [ ] Provisionar no Salesforce de teste um campo External ID único. Enviar por upsert com o ID local do lead como chave estável para envio manual e automático. Registrar tentativa, resultado e identificador remoto, com auditoria do envio bem-sucedido. Guardar falhas para reprocessamento.
- [x] Em `tests/e2e/leads.spec.ts`, enviar pelo contato e pela landing, conferir origem e UTM no painel, testar permissões e simular concorrência entre envio manual e automático e perda de resposta após gravação remota. O reenvio deve produzir um único lead no Salesforce.
- [x] No mesmo teste, simular falha na gravação pela landing e verificar que o download não inicia. Reenviar, confirmar um único lead e o download. Solicitar também a URL direta do PDF sem sessão nem token e verificar status 200 e o cabeçalho de não indexação.

## 6. Implementar chamados

- [x] Criar `src/lib/chamados.ts`, as tabelas de chamados e eventos no schema e as telas em `src/app/admin/(painel)/chamados/`. Gravar protocolo único no banco, fila, status, cronologia e responsável. Adotar os estados do protótipo.
- [x] Atualizar `src/app/api/chamados/route.ts` e `src/components/blocos/FormularioChamado.tsx` para gravar no módulo de chamados. Conservar o protocolo na resposta pública. A fila lista os registros próprios, inclusive quando o aviso por e-mail falha.
- [x] Criar `src/app/api/admin/chamados/[id]/route.ts` e `src/app/api/admin/chamados/[id]/respostas/route.ts`. Registrar mudança de status e resposta no histórico. Enfileirar a notificação na mesma transação da resposta, com estado e reenvio para falhas. Persistir a fila no PostgreSQL e compartilhar o mecanismo de processamento com os avisos de candidatura.
- [x] Em `tests/e2e/chamados.spec.ts`, abrir um chamado no site, localizar pelo protocolo, responder pelo painel, validar a mensagem no SMTP de teste e revisar o histórico com perfil de Suporte.

## 7. Implementar currículos via SFTP

- [x] Criar `src/lib/candidaturas.ts` e as tabelas de candidaturas e arquivos no esquema. Registrar referência SFTP, tamanho, tipo, estado e chave idempotente da submissão. Manter as áreas de `src/lib/validacao.ts` e a lista de formatos/tamanho do formulário atual, com validação tanto do arquivo quanto dos metadados.
- [x] Atualizar `src/app/api/candidaturas/route.ts` e `src/components/blocos/FormularioCandidatura.tsx`. Gerar no cliente uma chave de submissão e preservá-la nas tentativas da mesma candidatura. Reservar a candidatura como pendente, subir o arquivo a caminho temporário e promover para o destino final. Confirmar o registro e só então responder com sucesso. Reconciliar pendências e arquivos órfãos, incluindo interrupção entre o upload e a atualização no banco. Um novo envio com a mesma chave retoma a operação sem criar outro registro.
- [x] Criar `src/app/admin/(painel)/curriculos/` com filtro por área e `src/app/api/admin/curriculos/[id]/arquivo/route.ts`. A abertura exige sessão, permissão e link temporário vinculado à sessão, com validade inicial de 10 minutos. Auditar a abertura e entregar o arquivo pelo servidor. Programar arquivamento automático após 12 meses conforme o protótipo e permitir exclusão com tratamento de falha parcial.
- [x] Em `src/app/admin/(painel)/integracoes/page.tsx` e `src/app/api/admin/integracoes/candidaturas/route.ts`, adicionar um controle exclusivo do administrador para ativar ou desativar avisos de novas candidaturas e editar a lista de destinatários, incluindo o endereço do RH. Persistir a configuração no PostgreSQL. Começar com o aviso desativado até o endereço ser configurado. O endereço de e-mail, por si só, não concede permissão para abrir o currículo.
- [x] Se o aviso estiver ativo na confirmação da candidatura, gravar uma notificação única na fila junto com a confirmação no banco. Após a gravação, processar o envio pelo SMTP e registrar sucesso ou falha. O e-mail aponta para o registro no painel com acesso autenticado, e o arquivo fica no SFTP. Uma falha no SMTP permite reenvio do aviso, sem repetir a candidatura nem desfazer o upload. Desativar vale para novas candidaturas.
- [x] Em `tests/integration/curriculos.test.ts` e `tests/e2e/curriculos.spec.ts`, cobrir upload e download válidos, permissão negada, SFTP indisponível, interrupção após upload, reenvio e exclusão com recuperação após falha.
- [x] Nesses testes, salvar uma candidatura com o aviso desativado e verificar a ausência de e-mail. Ativar o aviso, incluir o RH e verificar a entrega para os destinatários configurados. Simular falha de SMTP e confirmar que o currículo continua abrindo pelo painel e que um reenvio não duplica a candidatura.

## 8. Publicar bio e cartões pelo painel

- [x] Criar `src/lib/bio.ts`, `src/app/admin/(painel)/bio/page.tsx`, `src/app/api/admin/bio/route.ts` e `src/app/(externos)/bio/page.tsx`. Persistir conteúdo, links, ordem e visibilidade. Separar rascunho da versão publicada e validar os destinos cadastrados.
- [x] Criar `src/lib/cartoes.ts`, `src/app/admin/(painel)/cartoes/`, `src/app/api/admin/cartoes/` e `src/app/(externos)/cartoes/[slug]/page.tsx`. Importar os sete cartões aprovados. Validar e reservar slugs únicos, gerar QR e vCard atualizados e reusar a mídia persistente para fotos.
- [x] Manter o endereço público estável depois da publicação. Cartão desativado redireciona ao site institucional. Gerar as saídas QR SVG/PNG, vCard e ZIP previstas no protótipo. Ativar redirecionamentos de domínios antigos apenas se a CORZ identificar QR codes ou links já distribuídos.
- [x] Criar `scripts/semear-ecossistema.ts` com carga inicial reproduzível. Importar a bio, os cartões e o material aprovado em chaves estáveis. Atualizar `scripts/semear.ts` para usar os novos papéis editoriais e ligar ambos os scripts ao comando `npm run semear`. A repetição não sobrescreve alterações feitas pelo painel.
- [x] Em `tests/e2e/paginas-publicas.spec.ts`, editar e reordenar links, confirmar que o rascunho não vaza, publicar, abrir cartão por slug, ler o endereço do QR, baixar vCard e confirmar o redirecionamento após desativação.

## 9. Homologar no EasyPanel e publicar uma vez

- [x] Completar `src/app/admin/(painel)/page.tsx` com os indicadores e atalhos do protótipo. Limitar consultas e contadores conforme o cargo. Em `tests/e2e/admin.spec.ts`, verificar conteúdo e ausência de dados restritos com perfis distintos.
- [ ] Configurar o App web na porta interna 3000 e o PostgreSQL persistente na rede interna. Usar os domínios e TLS pelo proxy do EasyPanel. Atualizar `IMPLANTACAO.md` com o passo a passo e remover a dependência do Caddy nesse modo de implantação.
- [ ] Configurar armazenamento de mídia, SFTP, credenciais Salesforce, SMTP das notificações previstas e agendamento dos jobs. Documentar as variáveis no exemplo de ambiente. Proteger os endpoints de cron e testar execução concorrente e reinício dos processos.
- [ ] Validar em homologação o download pela landing e a URL pública do PDF. Configurar os destinatários de candidatura, incluindo o endereço do RH, e homologar o aviso ligado e desligado. Definir o estado inicial do aviso no primeiro deploy.
- [ ] Antes da publicação, provisionar no Salesforce de produção o mesmo campo External ID único usado em teste. Conferir por consulta de metadados a conexão e o acesso da conta de integração aos objetos e campos exigidos pelo upsert.
- [x] Partir de ambiente vazio e executar a sequência completa de migração, carga inicial e criação da conta administrativa pelo alvo de operações. Verificar restauração do PostgreSQL, do volume de mídia e do SFTP privado, incluindo a leitura de um currículo restaurado com sua referência no banco. Testar o retorno usando imagem anterior compatível com o estado do banco ou restauração do conjunto.
- [ ] Rodar `npm run lint`, `npx tsc --noEmit`, `npm run test:unit`, `npm run test:integration`, `npm run build` e `npm run test:e2e`. Repetir a jornada de aceite em HTTPS no EasyPanel, com integrações de teste e cada perfil representado.
- [ ] Após aceite de homologação e confirmação dos domínios e segredos, publicar a imagem aprovada. Conferir saúde, painel, publicação editorial, origem dos leads, integração Salesforce, respostas de suporte, bio, cartões e confirmação de candidatura com arquivo acessível ao RH autorizado.

## Dependências e decisões operacionais

- A base do banco e das permissões precede os módulos. O roteamento precisa estar validado antes dos testes públicos por domínio. Currículos dependem de SFTP e materiais dependem de mídia persistente. O envio ao Salesforce depende de leads e do ambiente de teste da integração.
- Definir o endereço do RH e os demais destinatários antes de habilitar o aviso em produção. Para abrir o link, o RH precisa de conta com permissão de currículos. SMTP também atende convite, recuperação, chamados e materiais.
- A regra de acesso direto ao checklist vale para esse PDF da landing. Os materiais restritos do catálogo continuam com acesso por link temporário.
- Para homologação e publicação, a CORZ precisa disponibilizar destinos e credenciais de teste e de produção do SFTP, SMTP e Salesforce, acesso ao EasyPanel e controle dos domínios. O trabalho de implementação pode começar com serviços de teste.

## Verificação local

As imagens de operações e web foram verificadas com PostgreSQL descartável, Mailpit, OpenSSH e um simulador do Salesforce. O mesmo artefato standalone foi iniciado com configurações de homologação e produção. A carga inicial plantou a bio, os sete cartões e o material protegido. O teste de restauração copiou PostgreSQL, volume de mídia e SFTP para um conjunto novo e recuperou pelo painel o currículo original com o mesmo SHA-256.

Os testes da bio e dos cartões ficam em especificações Playwright separadas. Os testes de concorrência e perda da resposta após o upsert estão em `tests/integration/salesforce.test.ts`. O editor reutiliza o componente de texto da base dentro do novo fluxo de revisão, permissões e publicação.

O External ID e a conexão em uma organização Salesforce real, o aceite em HTTPS no EasyPanel e a publicação dependem do ambiente e dos acessos da CORZ. As etapas externas permanecem em aberto na lista acima.

A bateria final passou com 27 testes unitários, 16 de integração e 16 ponta a ponta. TypeScript e os builds passaram. O ESLint manteve os 14 avisos da base e a auditoria das dependências de produção retornou zero vulnerabilidades.
