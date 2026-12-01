---
status: completed
title: Apresentar médias no modal acessado pelo menu lateral
type: frontend
complexity: high
dependencies:
  - task_04
---

# Task 05: Apresentar médias no modal acessado pelo menu lateral

## Overview

Adicionar **Médias de uso** ao menu lateral e apresentar os dados em um modal com cards expansíveis por bicicleta. A interface deve carregar os dados somente ao abrir o modal e deixar claras as unidades, os estados da consulta e a regra de médias indisponíveis.

<critical>
- LEIA o PRD e a TechSpec antes de começar.
- REFERENCIE a TechSpec para detalhes de implementação — não duplique aqui.
- FOQUE NO QUE precisa ser alcançado, não em como.
- MINIMIZE CÓDIGO e siga os padrões de interface existentes.
- TESTES SÃO OBRIGATÓRIOS e fazem parte dos entregáveis.
</critical>

<requirements>
- O item do menu autenticado DEVE abrir o modal e manter o comportamento de navegação responsiva existente.
- Deve haver um card expansível por bicicleta, com tabela semântica de componentes/serviços, médias em km e horas e data do último registro em `dd/MM/yyyy`.
- A busca DEVE ocorrer somente enquanto o modal estiver aberto.
- Os controles de expansão DEVEM funcionar por toque e teclado, expor estado acessível e ter foco visível.
- A tela DEVE apresentar carregamento, erro, ausência de registros e conteúdo disponível.
- Médias indisponíveis DEVEM aparecer em branco, com a explicação aprovada visível no modal.
- O layout em telas estreitas DEVE manter valores associados aos rótulos e unidades.
</requirements>

## Subtasks
- [x] 5.1 Adicionar estado e opção do modal ao menu lateral e ao contêiner de modais.
- [x] 5.2 Buscar os dados do endpoint somente quando o modal estiver aberto.
- [x] 5.3 Criar cards expansíveis por bicicleta e tabela adaptável de componentes e serviços.
- [x] 5.4 Implementar a explicação e os estados de carregamento, erro e ausência de dados.
- [x] 5.5 Cobrir navegação, expansão acessível, conteúdo e estados com testes de componentes.

## Implementation Details

Consulte “Integração do modal” e “Documentação” na TechSpec. Reutilize o estado, o foco e a estrutura de modais atuais. A chamada deve usar o endpoint da tarefa 04 e seguir os padrões de busca já existentes.

### Relevant Files
- `src/components/Sidebar.tsx` — ações do menu lateral.
- `src/components/ModalContainer.tsx` — mapeamento e renderização dos modais.
- `src/contexts/AuthContext.tsx` — estado e abertura de modal.
- `src/lib/apiClient.ts` — convenções de chamadas à API.
- `src/hooks/useAutoSync.ts` — referência de uso do SWR.
- `src/components/ThresholdAlertModal.tsx` — referência para componente de modal.
- `src/styles/components/ModalContainer.module.css` — estilos e responsividade dos modais.
- `tests/unit/components/sidebar.test.tsx` — testes de ação do menu.
- `tests/unit/components/modal-related.test.tsx` — testes de comportamento comum dos modais.
- `tests/unit/components/modal-components.test.tsx` — padrões existentes para conteúdo de modal.

### Dependent Files
- `src/pages/api/app/equipment-usage-averages.ts` — endpoint consumido pela interface.
- `src/contracts/api.ts` — tipos da resposta que devem ser reutilizados ou ampliados.
- `src/components/ModalContainer.tsx` e `src/contexts/AuthContext.tsx` — pontos de registro do novo modal.

### Related ADRs
- [ADR-001: Apresentar médias em um modal próprio](adrs/adr-001.md) — define o acesso pelo menu, cards expansíveis e apresentação responsiva.
- [ADR-002: Reconstruir e servir médias a partir do histórico de atividades](adrs/adr-002.md) — define carregamento sob demanda pelo endpoint.

## Deliverables
- Item de menu autenticado e modal de médias de uso.
- Cards e tabela responsivos, com acessibilidade por teclado e toque.
- Busca sob demanda e estados visuais definidos no PRD/TechSpec.
- Testes unitários de componentes e integração da chamada autenticada **(OBRIGATÓRIO)**.
- Cobertura mínima de 80% dos componentes e adaptadores novos.

## Tests
- Unit tests:
  - [x] Selecionar o item do menu abre o modal e fecha o menu responsivo quando aplicável.
  - [x] Cada bicicleta recebida gera um card independente; expandir o card anuncia `aria-expanded` e revela a região correspondente.
  - [x] Duas médias são exibidas com seus rótulos e unidades corretos; médias `null` ficam visualmente em branco.
  - [x] A frase aprovada sobre o cálculo aparece no modal.
  - [x] Carregamento, erro, resposta vazia e dados válidos exibem estados diferentes e compreensíveis.
  - [x] Escape, foco e fechamento seguem o padrão compartilhado dos modais.
- Integration tests:
  - [x] O modal fechado não busca dados; abrir o modal ativa a busca do endpoint e fechar interrompe a consulta condicional.
  - [x] Resposta da API é renderizada sem expor campos internos ou notas privadas.
- Test coverage target: >=80%
- All tests must pass

## Success Criteria
- [x] All tests passing
- [x] Test coverage >=80%
- [x] A pessoa encontra as médias no menu, abre bicicletas individualmente e interpreta km e horas corretamente.
- [x] Modal funciona por teclado e toque e mantém nomes, valores e unidades associados em telas estreitas.
