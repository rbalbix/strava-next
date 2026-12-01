---
status: completed
title: Expor médias por endpoint autenticado
type: backend
complexity: medium
dependencies:
  - task_02
  - task_03
---

# Task 04: Expor médias por endpoint autenticado

## Overview

Criar um endpoint autenticado para entregar ao modal as médias do atleta da sessão. O endpoint deve servir o resumo pronto e reconstruí-lo a partir do histórico quando a chave estiver ausente ou desatualizada, sem expor dados privados das atividades.

<critical>
- LEIA o PRD e a TechSpec antes de começar.
- REFERENCIE a TechSpec para detalhes de implementação — não duplique aqui.
- FOQUE NO QUE precisa ser alcançado, não em como.
- MINIMIZE CÓDIGO e preserve os padrões de API existentes.
- TESTES SÃO OBRIGATÓRIOS e fazem parte dos entregáveis.
</critical>

<requirements>
- O endpoint DEVE aceitar somente `GET` e responder `405` para métodos não permitidos.
- O atleta DEVE ser obtido como `StravaId` string da sessão autenticada; a rota NÃO DEVE aceitar um ID arbitrário do cliente nem converter o ID para `number`.
- A rota DEVE retornar `401` sem sessão e `500` em falha interna.
- Resumo ausente ou cuja versão não corresponde ao histórico DEVE ser reconstruído antes da resposta.
- A resposta DEVE conter somente bicicletas, equipamentos/serviços e médias necessárias à interface.
- Notas privadas e conteúdo detalhado das atividades NÃO DEVEM ser retornados.
</requirements>

## Subtasks
- [x] 4.1 Criar a rota GET autenticada seguindo os endpoints existentes.
- [x] 4.2 Montar a resposta pública com médias em km e horas e valores indisponíveis representados de forma segura.
- [x] 4.3 Detectar resumo ausente ou desatualizado e reconstruir antes de responder.
- [x] 4.4 Testar autenticação, métodos, reconstrução, isolamento por atleta e falhas.

## Implementation Details

Consulte “Endpoint” e “Modelo armazenado” na TechSpec. Use o wrapper autenticado existente e os serviços server-side da tarefa 02. A rota é a fronteira de segurança para os dados exibidos; não exponha a chave Redis por `remoteStorage`.

### Relevant Files
- `src/pages/api/app/equipment-thresholds.ts` — padrão de rota autenticada para equipamentos.
- `src/pages/api/app/dashboard.ts` — padrão de resposta do painel autenticado.
- `src/server/auth.ts` — wrapper e identidade da sessão.
- `src/services/redis.ts` — acesso Redis no servidor.
- `tests/integration/equipment-thresholds.test.ts` — padrões de teste de rota autenticada.
- `tests/integration/dashboard.test.ts` — padrões de teste de integração do endpoint.

### Dependent Files
- Serviço de resumo da tarefa 02 — lê e grava o resumo versionado.
- Fluxo sincronizador da tarefa 03 — mantém o resumo atualizado após mudanças.
- Componente do modal da tarefa 05 — consumirá a resposta do endpoint, incluindo a data local do último registro por equipamento.

### Related ADRs
- [ADR-002: Reconstruir e servir médias a partir do histórico de atividades](adrs/adr-002.md) — define leitura sob demanda, reconstrução e identidade obtida da sessão.

## Deliverables
- Endpoint `GET /api/app/equipment-usage-averages` autenticado.
- Resposta mínima com dados de bicicleta, componente/serviço e médias em km e horas.
- Testes de integração cobrindo autenticação, reconstrução e privacidade **(OBRIGATÓRIO)**.
- Cobertura mínima de 80% do código novo da rota e do adaptador de resposta.

## Tests
- Unit tests:
  - [x] A conversão da resposta mantém unidades km e horas e representa médias indisponíveis sem números inventados.
  - [x] A resposta não inclui notas privadas, conteúdo de atividades ou campos internos do cache.
- Integration tests:
- [x] Requisição sem sessão retorna `401`; método diferente de GET retorna `405`.
- [x] A resposta usa a identidade string exata da sessão mesmo que a requisição inclua um ID de outro atleta.
- [x] Um ID de sessão maior que `Number.MAX_SAFE_INTEGER` é preservado exatamente na chave Redis consultada.
- [x] Cache ausente ou `lastUpdated` divergente provoca reconstrução antes da resposta.
- [x] Cache atual é servido sem reconstruir todo o histórico.
- [x] Falha Redis ou de reconstrução retorna `500` sem vazar detalhes internos.
- Test coverage target: >=80%
- All tests must pass

## Success Criteria
- [x] All tests passing
- [x] Test coverage >=80%
- [x] Somente o atleta autenticado acessa seu resumo, e a interface recebe apenas os campos necessários.
- [x] Resumos ausentes ou antigos são reconstruídos antes de serem entregues.
