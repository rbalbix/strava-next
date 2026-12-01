---
status: completed
title: Persistir o resumo versionado de médias por atleta
type: backend
complexity: medium
dependencies:
  - task_01
---

# Task 02: Persistir o resumo versionado de médias por atleta

## Overview

Adicionar a chave Redis derivada por atleta e os leitores e gravadores no servidor para armazenar o resultado do cálculo junto à versão do histórico usado. Isso permite consultas rápidas e detecção de um resumo ausente ou desatualizado, mantendo as atividades como fonte de verdade.

<critical>
- LEIA o PRD e a TechSpec antes de começar.
- REFERENCIE a TechSpec para detalhes de implementação — não duplique aqui.
- FOQUE NO QUE precisa ser alcançado, não em como.
- MINIMIZE CÓDIGO e preserve o escopo desta tarefa.
- TESTES SÃO OBRIGATÓRIOS e fazem parte dos entregáveis.
</critical>

<requirements>
- A configuração DEVE definir `strava:equipment-usage-averages:<athleteId>` como chave por atleta.
- O parâmetro do atleta DEVE usar o tipo interno `StravaId` (string decimal canônica).
- O formato persistido DEVE conter a versão `lastUpdated` da origem e o resumo calculado.
- Leitura e gravação DEVEM ocorrer somente no servidor e usar o cliente Redis existente.
- A nova chave NÃO DEVE ser incluída no allowlist de `remoteStorage`.
- A geração da chave DEVE usar a string exata do ID e preservar IDs maiores que `Number.MAX_SAFE_INTEGER` sem arredondamento.
- As operações internas NÃO DEVEM aceitar `number` como compatibilidade transitória; a conversão de IDs externos ocorre antes de chamar este serviço.
- Erros do Redis DEVEM continuar distinguíveis de resumo ausente para permitir tratamento correto pelos chamadores.
</requirements>

## Subtasks
- [x] 2.1 Adicionar a fábrica da chave de médias por atleta à configuração Redis.
- [x] 2.2 Definir o tipo do resumo persistido com sua versão de origem.
- [x] 2.3 Criar operações de servidor para ler e gravar o resumo.
- [x] 2.4 Testar a chave, a versão e os casos de ausência, desatualização e falha Redis.

## Implementation Details

Consulte “Modelo armazenado” e “Decisões técnicas e riscos” na TechSpec. Esta tarefa define o acesso ao resumo e sua versão; a integração ao fluxo de atividades fica na tarefa 03 e a reconstrução sob demanda no endpoint fica na tarefa 04.

### Relevant Files
- `src/config/index.ts` — reúne as fábricas de chaves Redis por atleta.
- `src/services/redis.ts` — cliente Redis usado pelos serviços de servidor.
- `src/services/statistics.ts` — referência para formatos e integração futura do resumo.
- `tests/unit/config/index.test.ts` — testes das fábricas de chaves.
- `tests/unit/services/redis.test.ts` — referência dos padrões de acesso ao Redis.

### Dependent Files
- `src/pages/api/webhook.ts` — usará a chave para atualizar e remover o resumo na tarefa 03.
- Novo serviço do resumo de médias — será usado pelo fluxo de estatísticas e endpoint.
- `src/pages/api/app/equipment-usage-averages.ts` — usará as operações na tarefa 04.

### Related ADRs
- [ADR-002: Reconstruir e servir médias a partir do histórico de atividades](adrs/adr-002.md) — define chave, versão, fonte de verdade e acesso exclusivamente no servidor.

## Deliverables
- Fábrica da nova chave Redis por atleta e tipo do resumo versionado.
- Operações de servidor para carregar e persistir o resumo.
- Testes unitários e de integração com Redis mockado **(OBRIGATÓRIO)**.
- Cobertura mínima de 80% do novo serviço de persistência.

## Tests
- Unit tests:
  - [x] A fábrica produz a chave exata para `StravaId` string, incluindo um valor maior que `Number.MAX_SAFE_INTEGER` sem conversão numérica.
  - [x] O contrato TypeScript do serviço e da fábrica usa `StravaId`, sem aceitar `number` internamente.
  - [x] A leitura retorna o resumo e a versão armazenados sem transformação indevida.
  - [x] Uma chave ausente é representada como ausência, sem ser confundida com falha Redis.
  - [x] A gravação persiste o resumo com o `lastUpdated` fornecido.
  - [x] Falhas do Redis são propagadas ao chamador.
- Integration tests:
  - [x] O serviço usa a chave por atleta correta para ler e gravar e não acessa chaves de outro atleta.
  - [x] A configuração de `remoteStorage` continua rejeitando a chave derivada de médias.
- Test coverage target: >=80%
- All tests must pass

## Success Criteria
- All tests passing
- Test coverage >=80%
- O resumo pode ser identificado como atual ou desatualizado pela versão do histórico.
- A chave permanece acessível somente por código de servidor.
