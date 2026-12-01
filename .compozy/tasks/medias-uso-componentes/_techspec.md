# Especificação técnica: Médias de uso de componentes

## Resumo executivo

A funcionalidade adiciona um modal de **Médias de uso**, acessado pelo menu lateral. O modal busca os dados somente quando é aberto e mostra cards expansíveis por bicicleta, com uma tabela de componentes e serviços e suas médias em km e horas.

O histórico de atividades em Redis continua sendo a fonte de verdade. Um módulo puro calcula os períodos de uso a partir desse histórico; o fluxo atual de atualização das estatísticas grava o resultado em uma chave de médias por atleta. A decisão favorece consistência e consultas rápidas, com o custo de recalcular o resumo quando o histórico muda.

## Arquitetura do sistema

### Visão geral

1. Os webhooks do Strava adicionam, editam ou removem atividades em `strava:activities:<athleteId>`.
2. O fluxo de atualização das estatísticas lê o histórico e chama o módulo puro de médias.
3. O módulo agrupa as atividades por bicicleta e evento de manutenção ou serviço, calcula os períodos encerrados e as médias.
4. O fluxo grava as médias em `strava:equipment-usage-averages:<athleteId>`, junto à versão do histórico usada no cálculo.
5. Ao abrir o modal, o cliente chama um endpoint autenticado. O endpoint lê a chave de médias. Se ela estiver ausente ou desatualizada, reconstrói o resumo antes de responder.
6. O modal apresenta um card para cada bicicleta e expande uma tabela acessível com os resultados.

O fluxo atual já serializa atualizações de estatísticas por atleta. A reconstrução da chave deve usar esse fluxo para evitar que atualizações concorrentes gravem resumos fora de ordem. O endpoint deve obter o `athleteId` da sessão autenticada, conforme o padrão existente.

### Identificadores Strava

O código interno usa `StravaId` como string decimal canônica. A sessão autenticada, os serviços e as fábricas de chave Redis recebem essa forma; o cálculo e o resumo de médias DEVEM manter o ID como string e nunca convertê-lo para `number`. As fronteiras do Strava ainda aceitam campos numéricos e normalizam esses valores na entrada, mas essa união não deve se propagar para os serviços da funcionalidade.

A migração concluída na Fase 7 já converteu os IDs numéricos dos caches legados de atividades para strings e removeu a união transitória dos tipos internos. Esta feature não precisa aceitar IDs mistos nem executar outro backfill. Consulte o [plano da migração de IDs Strava](../../../docs/superpowers/plans/2026-11-30-strava-64bit-ids-plan.md) para as decisões e evidências da migração.

## Desenho de implementação

### Interface principal

O módulo de cálculo recebe o histórico de atividades e as referências das bicicletas. Ele não lê nem grava Redis.

```ts
type UsageAverage = {
  equipmentId: string;
  averageDistance: number | null;
  averageMovingTime: number | null;
  lastRecordDate: string;
};

function buildUsageAverages(
  activities: ActivityBase[],
  bikes: BikeReference[],
): BikeUsageAverages[];
```

Os valores são armazenados em metros e segundos, como os dados atuais; a interface os apresenta em km e horas. `null` representa uma média indisponível e resulta em um campo visualmente em branco.

### Cálculo histórico

- Ordenar as atividades cronologicamente e separá-las por bicicleta.
- Aplicar as regras existentes de identificação de eventos: atividade marcada com `*`, nota privada e códigos de equipamento.
- Para cada equipamento, somar distância e tempo das atividades até o evento de manutenção ou serviço que encerra o período. Incluir a atividade marcada no período que termina naquele evento.
- O primeiro período começa no início do histórico disponível.
- Não incluir o período ainda em andamento depois do evento mais recente.
- Calcular a média aritmética dos períodos encerrados, separadamente para km e tempo.
- Com apenas um período encerrado, retornar médias indisponíveis para as duas unidades.
- Manter os períodos independentes por bicicleta e equipamento. Aplicar as regras existentes de marcações relacionadas, como equipamentos registrados em pares.
- Incluir apenas bicicletas. As referências das bicicletas e seus nomes vêm dos dados de equipamentos já disponíveis no fluxo de estatísticas; bicicletas sem eventos podem ser apresentadas com uma lista vazia.

### Modelo armazenado

Nova chave:

`strava:equipment-usage-averages:<athleteId>`

O valor contém:

- A versão `lastUpdated` do histórico de atividades usado no cálculo.
- As bicicletas com `gearId` e nome.
- Os equipamentos e serviços registrados por bicicleta.
- As médias em metros e segundos, ou `null` quando há apenas um período registrado.

O histórico permanece como fonte de verdade. A chave nova é um resumo derivado e pode ser reconstruída.

A chave deve ser lida e gravada somente no servidor. A validação atual do `remoteStorage` aceita apenas as chaves de atividades e estatísticas; a implementação deve usar o acesso Redis de servidor já existente, sem ampliar esse allowlist. A exclusão dos dados de um atleta também deve remover sua chave de médias.

### Endpoint

Adicionar `GET /api/app/equipment-usage-averages`.

- Usar o wrapper de rota autenticada existente.
- Não aceitar `athleteId` na query ou no corpo; obtê-lo como `StravaId` string da sessão.
- Preservar o `StravaId` string ao construir as chaves Redis; nunca converter o ID para `number`.
- Retornar bicicletas, equipamentos/serviços e médias em km e horas.
- Incluir a data local do registro mais recente de cada componente/serviço; a interface a apresenta em `dd/MM/yyyy` sob a coluna “Último”.
- Retornar `401` sem sessão, `405` para métodos não permitidos e `500` em falha interna.
- Não enviar notas privadas, conteúdo das atividades ou outros dados que a interface não precisa.

Referências: [Next.js Pages Router API Routes](https://nextjs.org/docs/pages/building-your-application/routing/api-routes) e [SWR: busca condicional](https://swr.vercel.app/docs/conditional-fetching).

### Integração do modal

- Adicionar uma opção de modal ao estado existente e renderizá-la em `ModalContainer`.
- Adicionar um item no sidebar autenticado que abre **Médias de uso**.
- Buscar dados somente enquanto o modal estiver aberto, usando uma chave SWR condicional.
- Mostrar estados de carregamento, erro, ausência de registros e conteúdo disponível.
- Usar botão de expansão com estado acessível e tabela semântica com componente, médias em km e horas, e data do último registro. Em telas estreitas, adaptar as linhas para manter cada valor associado ao seu rótulo e unidade.
- Formatar km e horas com os utilitários de número e tempo existentes.

### Documentação

Repetir a frase aprovada na tela, no README e na página **Como funciona**:

> As médias são calculadas com os valores de km e horas acumulados para o equipamento. As médias dos equipamentos que possuem apenas uma manutenção ficarão em branco.

## Análise de impacto

| Área | Impacto | Ação necessária |
|---|---|---|
| Cálculo de estatísticas | Modificada | Chamar o módulo de médias na atualização do histórico |
| Redis e configuração | Modificada | Definir e manter a nova chave por atleta |
| API autenticada | Nova | Ler o resumo sob demanda e reconstruí-lo se ausente ou desatualizado |
| Sidebar e estado de modal | Modificada | Adicionar o item e o modal |
| Interface de médias | Nova | Exibir cards, tabela e estados de tela |
| README e Como funciona | Modificada | Incluir a frase explicativa |

## Estratégia de validação

A pessoa pediu que a implementação seja validada. A cobertura planejada inclui:

### Testes unitários

- Média de dois ou mais períodos.
- Primeiro período calculado desde o início do histórico disponível.
- Inclusão da atividade marcada no período que termina naquele evento.
- Exclusão do período após o evento mais recente.
- Médias em branco com apenas um registro.
- Equipamentos diferentes e bicicletas diferentes sem mistura de valores.
- Códigos de manutenção e regras de relação entre equipamentos existentes.

### Testes de integração

- Criação e atualização da chave quando atividades são incluídas, editadas ou removidas.
- Reconstrução quando a chave está ausente ou sua versão diverge do histórico.
- Leitura pelo endpoint somente para o atleta da sessão autenticada.
- Remoção da chave quando os dados do atleta são excluídos.

### Validação da interface e segurança

- Validar toque, teclado, foco visível, expansão acessível, tabela e estados de carregamento/erro.
- Revisar os arquivos de interface com as Web Interface Guidelines e as práticas de React/Next.js.
- Fazer revisão de segurança no endpoint e no acesso ao Redis.
- Conferir a frase nos três locais de documentação definidos.

## Sequenciamento do desenvolvimento

1. Criar o módulo puro de cálculo e seus testes unitários — sem dependências de etapas anteriores.
2. Adicionar a nova chave e a gravação versionada — depende da etapa 1.
3. Integrar a reconstrução ao fluxo de atualização e à exclusão de dados do atleta — depende das etapas 1 e 2.
4. Criar o endpoint autenticado e o comportamento de reconstrução em caso de cache ausente/desatualizado — depende das etapas 2 e 3.
5. Integrar sidebar, modal, busca condicional e estados da interface — depende da etapa 4.
6. Atualizar README e Como funciona; realizar revisão visual, de acessibilidade e de segurança — depende da copy definida no PRD e da etapa 5.

## Monitoramento e observabilidade

- Registrar reconstruções da chave com duração, quantidade de atividades e resultado.
- Registrar falhas de leitura ou gravação sem incluir notas privadas ou conteúdo das atividades.
- Observar a duração da primeira reconstrução e o tempo de resposta do endpoint para históricos maiores.
- Confirmar que aberturas normais do modal leem o resumo existente sem recalcular o histórico.

## Decisões técnicas e riscos

- **Reconstrução completa:** escolhida em vez de atualizar médias incrementalmente, pois facilita tratar edições, remoções e mudanças de marcação.
- **Carregamento sob demanda:** escolhido em vez de incluir médias em toda resposta do painel; o modal pode exibir um breve carregamento.
- **Cálculo isolado:** módulo puro mantém a matemática separada do Redis e facilita sua validação.
- **Histórico incompleto:** o primeiro período usa apenas as atividades disponíveis; se a peça foi instalada antes do histórico rastreado, a média pode não representar toda a vida útil.
- **Falha ao gravar o resumo:** guardar a versão de origem permite detectar e reconstruir um resumo desatualizado.
- **Cache ausente na primeira abertura:** reconstruir antes de responder pode aumentar a espera nessa primeira consulta; as aberturas seguintes usam o resumo pronto.

## Registros de decisão de arquitetura

- [ADR-001: Apresentar médias em um modal próprio](adrs/adr-001.md) — Define o acesso pelo menu lateral, o modal e os cards expansíveis por bicicleta.
- [ADR-002: Reconstruir e servir médias a partir do histórico de atividades](adrs/adr-002.md) — Define chave derivada por atleta, reconstrução completa, cálculo isolado e leitura sob demanda.
