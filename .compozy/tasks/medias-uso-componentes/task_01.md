---
status: completed
title: Calcular médias históricas de uso por bicicleta e componente
type: backend
complexity: medium
dependencies: []
---

# Task 01: Calcular médias históricas de uso por bicicleta e componente

## Overview

Criar o cálculo puro das médias de uso usando o histórico de atividades e os eventos de manutenção ou serviço. O resultado precisa manter bicicletas e componentes separados e seguir as regras de períodos aprovadas, para que outros fluxos possam reutilizá-lo sem depender do Redis.

<critical>
- LEIA o PRD e a TechSpec antes de começar.
- REFERENCIE a TechSpec para detalhes de implementação — não duplique aqui.
- FOQUE NO QUE precisa ser alcançado, não em como.
- MINIMIZE CÓDIGO e preserve o escopo desta tarefa.
- TESTES SÃO OBRIGATÓRIOS e fazem parte dos entregáveis.
</critical>

<requirements>
- O cálculo DEVE ser uma função pura, sem acesso ao Redis, Strava ou estado global.
- O cálculo DEVE seguir as regras da seção “Cálculo histórico” da TechSpec e retornar distância e tempo independentemente.
- O primeiro período DEVE começar no início do histórico disponível; cada atividade marcada DEVE encerrar o período que inclui essa atividade.
- O período em andamento após o evento mais recente NÃO DEVE entrar na média.
- Com apenas um período encerrado, o resultado DEVE indicar médias indisponíveis para km e horas.
- Valores de bicicletas, componentes e regras existentes de equipamentos relacionados NÃO DEVEM ser misturados nem alterados.
- A ordenação necessária NÃO DEVE modificar o array de entrada.
</requirements>

## Subtasks
- [x] 1.1 Definir os tipos de entrada e saída do cálculo no domínio existente.
- [x] 1.2 Calcular períodos encerrados por bicicleta e componente usando os códigos e marcações de manutenção existentes.
- [x] 1.3 Calcular as médias em metros e segundos e representar valores indisponíveis como `null`.
- [x] 1.4 Cobrir regras, limites e equipamentos relacionados com testes.

## Implementation Details

Consulte “Desenho de implementação”, “Cálculo histórico” e “Estratégia de validação” na TechSpec. Reutilize os formatos de atividade e os reconhecedores de equipamentos existentes. Esta tarefa não integra o cálculo ao ciclo de atualização nem cria acesso ao Redis.

### Relevant Files
- `src/services/activity.ts` — define o formato base de atividade.
- `src/services/statistics.ts` — contém o fluxo e as regras de reconhecimento já usadas para estatísticas.
- `src/services/noteCodes.ts` — interpreta códigos relacionados a manutenção e equipamentos.
- `src/services/equipment.ts` — contém regras de identificação de equipamentos.
- `tests/unit/services/statistics.test.ts` — padrão de fixtures e testes das regras existentes.
- `tests/unit/services/statistics-flow.test.ts` — referência de dados usados no fluxo de estatísticas.

### Dependent Files
- `src/services/statistics.ts` — chamará o cálculo na tarefa 03.
- Novo módulo de cálculo de médias — será consumido pelas tarefas 02 e 03.

### Related ADRs
- [ADR-002: Reconstruir e servir médias a partir do histórico de atividades](adrs/adr-002.md) — define o cálculo a partir do histórico completo.

## Deliverables
- Módulo puro de cálculo de médias históricas por bicicleta e equipamento.
- Testes unitários cobrindo regras e casos-limite **(OBRIGATÓRIO)**.
- Teste de integração do cálculo com fixtures no formato real de atividades e as regras existentes de reconhecimento **(OBRIGATÓRIO)**.
- Cobertura mínima de 80% do módulo novo.

## Tests
- Unit tests:
  - [x] Dois ou mais períodos encerrados produzem a média aritmética esperada em metros e segundos.
  - [x] A primeira atividade marcada integra o período iniciado no começo do histórico disponível.
  - [x] A atividade marcada encerra o período e sua distância e tempo entram nesse período.
  - [x] Atividades posteriores ao último evento marcado não entram no resultado.
  - [x] Um único evento encerrado retorna `null` para as duas médias.
  - [x] Bicicletas e equipamentos diferentes não compartilham valores.
  - [x] Equipamentos relacionados seguem as regras existentes e o array de entrada permanece inalterado.
- Integration tests:
  - [x] Uma sequência de atividades com os formatos reais, códigos de serviço e bicicleta produz o agrupamento esperado (`tests/integration/usage-averages.test.ts`).
- Test coverage target: >=80%
- All tests must pass

## Success Criteria
- All tests passing
- Test coverage >=80%
- O cálculo retorna médias reproduzíveis sem efeitos colaterais ou acesso a infraestrutura.
- Regras temporais e relações de equipamento preservam o comportamento definido no PRD e TechSpec.
