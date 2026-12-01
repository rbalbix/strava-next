---
status: completed
title: Manter o resumo sincronizado com o histórico de atividades
type: backend
complexity: high
dependencies:
  - task_01
  - task_02
---

# Task 03: Manter o resumo sincronizado com o histórico de atividades

## Overview

Integrar o cálculo e o armazenamento ao fluxo existente que processa mudanças nas atividades, para que inclusões, edições e remoções atualizem o resumo completo do atleta. A exclusão dos dados do atleta também precisa remover a chave derivada, sem permitir que um processamento concorrente a recrie depois da exclusão.

<critical>
- LEIA o PRD e a TechSpec antes de começar.
- REFERENCIE a TechSpec para detalhes de implementação — não duplique aqui.
- FOQUE NO QUE precisa ser alcançado, não em como.
- MINIMIZE CÓDIGO e preserve os fluxos existentes.
- TESTES SÃO OBRIGATÓRIOS e fazem parte dos entregáveis.
</critical>

<requirements>
- O fluxo DEVE recalcular o resumo completo após persistir o histórico alterado.
- Inclusões, edições e remoções de atividades DEVEM refletir no resumo gravado.
- O resumo DEVE usar a versão do histórico que foi processada.
- A reconstrução DEVE respeitar a serialização por atleta já existente para evitar gravações fora de ordem.
- A exclusão dos dados do atleta DEVE apagar a chave de médias junto às demais chaves pertinentes.
- Processamento concorrente iniciado antes da exclusão NÃO DEVE recriar dados do atleta após a exclusão.
</requirements>

## Subtasks
- [x] 3.1 Ligar o módulo puro ao fluxo de atualização das estatísticas após a escrita do histórico.
- [x] 3.2 Recalcular e gravar o resumo nas mudanças de inclusão, edição e remoção.
- [x] 3.3 Incluir a chave derivada no fluxo de exclusão dos dados do atleta.
- [x] 3.4 Cobrir sincronização, concorrência e exclusão nos testes do fluxo e do webhook.

## Implementation Details

Consulte “Arquitetura do sistema”, “Modelo armazenado” e “Monitoramento e observabilidade” na TechSpec. Preserve a serialização por atleta e os demais efeitos do fluxo de estatísticas. O endpoint e a interface não fazem parte desta tarefa.

### Relevant Files
- `src/services/statistics.ts` — processa atualizações serializadas e persiste histórico e estatísticas.
- `src/pages/api/webhook.ts` — recebe criação, edição, exclusão de atividades e exclusão do atleta.
- `src/services/activity.ts` — fornece o formato de atividades armazenado.
- `src/config/index.ts` — fornece as chaves por atleta.
- `tests/unit/services/statistics-flow.test.ts` — cobre serialização e fluxo de atualização.
- `tests/integration/webhook.test.ts` — cobre eventos de atividades e exclusão de atleta.

### Dependent Files
- Chave e serviço de resumo definidos na tarefa 02 — fornecem persistência versionada.
- Módulo puro da tarefa 01 — calcula cada reconstrução.
- Endpoint da tarefa 04 — depende do cache atualizado e da semântica de versão.

### Related ADRs
- [ADR-002: Reconstruir e servir médias a partir do histórico de atividades](adrs/adr-002.md) — define reconstrução completa após mudanças e sincronização da chave.

## Deliverables
- Integração da reconstrução completa ao fluxo de atividades.
- Limpeza da chave de médias ao excluir dados do atleta.
- Testes unitários do fluxo e testes de integração do webhook **(OBRIGATÓRIO)**.
- Cobertura mínima de 80% do código de integração novo.

## Tests
- Unit tests:
  - [x] Uma inclusão grava um resumo baseado no histórico atualizado e em sua versão atual.
  - [x] Uma edição substitui o resumo anterior, sem manter valores da atividade antiga.
  - [x] Uma remoção recalcula o resumo sem a atividade removida.
  - [x] Duas atualizações do mesmo atleta são serializadas e não deixam uma versão antiga por último.
- Integration tests:
  - [x] Eventos de criação, edição e remoção no webhook atualizam a chave de médias após atualizar o histórico.
  - [x] Exclusão do atleta remove a chave de médias junto aos dados existentes.
  - [x] Uma reconstrução concorrente não recria a chave depois da exclusão do atleta.
- Test coverage target: >=80%
- All tests must pass

## Success Criteria
- [x] All tests passing
- [x] Test coverage >=80%
- [x] A chave sempre representa o histórico persistido mais recente após o processamento de mudanças.
- [x] A exclusão do atleta remove o resumo e impede sua recriação por trabalho concorrente.
