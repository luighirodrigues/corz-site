# Instruções para agentes

## Contexto do repositório

Comece pelo [índice do vault](docs/README.md) e leia as notas dos fluxos, regras e decisões relevantes para a tarefa. Use os caminhos e funções citados para conferir o comportamento no código e nos testes. Ao trabalhar em `corz-site/`, siga também as instruções de [corz-site/AGENTS.md](corz-site/AGENTS.md).

## Orquestração de agentes

Quando o usuário pedir orquestração, coordenação de subagentes, delegação ou trabalho paralelo com agentes, use `orchestrate-agents` como a skill principal. Leia `~/.codex/skills/orchestrate-agents/SKILL.md` antes de preparar os briefs ou lançar agentes. Em caso de sobreposição com outras skills de orquestração, priorize o fluxo de `orchestrate-agents` e use as demais como complemento.

Aplique esse fluxo com as ferramentas de delegação e as permissões da sessão. Respeite os modelos, os provedores e o escopo autorizados para a tarefa, inclusive para commits, pushes e PRs.
