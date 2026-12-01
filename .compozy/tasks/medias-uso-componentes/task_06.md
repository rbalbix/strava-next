---
status: completed
title: Documentar e qualificar a funcionalidade
type: docs
complexity: medium
dependencies:
  - task_05
---

# Task 06: Documentar e qualificar a funcionalidade

## Overview

Explicar o cálculo no README e na página **Como funciona**, usando a mesma frase apresentada no modal. Ao concluir, verificar os fluxos integrados e revisar a segurança do endpoint e da chave Redis para confirmar que a funcionalidade segue os limites definidos na TechSpec.

<critical>
- LEIA o PRD e a TechSpec antes de começar.
- REFERENCIE a TechSpec para detalhes de implementação — não duplique aqui.
- FOQUE NO QUE precisa ser alcançado, não em como.
- MINIMIZE CÓDIGO e preserve o texto aprovado.
- TESTES SÃO OBRIGATÓRIOS e fazem parte dos entregáveis.
</critical>

<requirements>
- README e página **Como funciona** DEVEM incluir a frase aprovada no PRD sem alterar seu significado.
- A tela, README e página **Como funciona** DEVEM explicar a regra de forma consistente.
- A revisão DEVE confirmar que o endpoint deriva o atleta da sessão e não aceita ID arbitrário.
- A nova chave Redis DEVE permanecer fora do allowlist de `remoteStorage` e ser acessada apenas pelo servidor.
- A verificação DEVE cobrir atualização por inclusão, edição e remoção, além da limpeza na exclusão do atleta.
- A revisão visual DEVE conferir responsividade, foco, navegação por teclado, expansão e associação dos valores às unidades.
</requirements>

## Subtasks
- [x] 6.1 Incluir a explicação aprovada em `Readme.md` e `HowItWorksContent`.
- [x] 6.2 Atualizar o teste de documentação para proteger a presença e consistência da frase.
- [x] 6.3 Revisar autenticação, isolamento do atleta, campos retornados e acesso server-only ao Redis.
- [x] 6.4 Executar e registrar a suíte de testes necessária e revisar a experiência em telas estreitas e por teclado.

## Implementation Details

Consulte “Documentação”, “Estratégia de validação” e “Monitoramento e observabilidade” na TechSpec. A frase a reproduzir é:

> As médias são calculadas com os valores de km e horas registrados nas manutenções e nos serviços. O uso acumulado desde o último registro não entra na conta. Com apenas um registro, os dois valores ficam em branco.

### Relevant Files
- `Readme.md` — documentação principal do produto.
- `src/components/HowItWorksContent.tsx` — conteúdo da página **Como funciona**.
- `src/pages/como-funciona.tsx` — página que apresenta o conteúdo de ajuda.
- `tests/unit/docs/discovery-texts.test.tsx` — verifica textos explicativos em README e conteúdo renderizado.
- `src/pages/api/app/equipment-usage-averages.ts` — rota a revisar quanto a autenticação e dados retornados.
- `src/config/index.ts` — verificar que a chave derivada não foi liberada em `remoteStorage`.

### Dependent Files
- Modal da tarefa 05 — deve apresentar a mesma explicação e estados acessíveis.
- Endpoint da tarefa 04 — alvo da revisão de segurança e do fluxo ponta a ponta.
- Fluxo da tarefa 03 — alvo da verificação de atualização e exclusão do resumo.

### Related ADRs
- [ADR-001: Apresentar médias em um modal próprio](adrs/adr-001.md) — define a experiência e a necessidade de explicar o cálculo perto dos valores.
- [ADR-002: Reconstruir e servir médias a partir do histórico de atividades](adrs/adr-002.md) — define segurança, fonte de verdade e sincronização do resumo.

## Deliverables
- Frase aprovada documentada em `Readme.md` e na página **Como funciona**.
- Teste protegendo a consistência da documentação **(OBRIGATÓRIO)**.
- Registro de revisão da integração, segurança, acessibilidade e responsividade.
- Testes unitários, de integração e regressão relevantes executados e aprovados **(OBRIGATÓRIO)**.
- Cobertura mínima de 80% para código novo abrangido pelos testes desta tarefa.

## Tests
- Unit tests:
  - [x] O conteúdo de README inclui a frase aprovada completa.
  - [x] O conteúdo renderizado de **Como funciona** inclui a frase aprovada completa.
  - [x] O teste confirma que os dois locais mantêm a mesma explicação sobre registros, uso acumulado e um único registro.
- Integration tests:
  - [x] O fluxo de webhook mantém o resumo após inclusão, edição e remoção e apaga o resumo na exclusão do atleta.
  - [x] A rota autenticada entrega somente os dados do atleta da sessão e não inclui notas privadas.
  - [x] O fluxo modal-menu-endpoint exibe os resultados e mantém carregamento sob demanda.
- Test coverage target: >=80%
- All tests must pass

## Success Criteria
- [x] All tests passing
- [x] Test coverage >=80%
- [x] A explicação é consistente no modal, README e página **Como funciona**.
- [x] Revisões confirmam proteção da sessão, isolamento Redis, limpeza de dados e acessibilidade básica.
