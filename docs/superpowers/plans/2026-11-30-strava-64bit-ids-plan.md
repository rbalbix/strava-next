# Plano v2 — Migração Strava 64-bit IDs (`id_str` / `*_id_str`)

- **Data**: 30/11/2026 (v2 — atualizada após o incidente de webhook de 27/11/2026)
- **Prazo Strava**: 01/06/2027 (ids de Activity/Athlete podem passar a ser 64-bit)
- **Campo novo**: `id_str` em Activities/Athletes no REST (changelog 13/11/2026, já em produção);
  `object_id_str`/`owner_id_str` no webhook (em produção desde ~27/11/2026 — **docs do webhook
  do Strava continuam defasados**, rechecado em 01/12/2026; o changelog REST documenta o `id_str`
  desde 13/11/2026).
- **Gate de qualidade**: `yarn validate` (lint + typecheck + testes + build).

## 1. Contexto do incidente (27/11/2026)

O Strava passou a enviar `object_id_str` e `owner_id_str` nos eventos de webhook.
O validador usava `z.strict()` e rejeitava os campos desconhecidos com **HTTP 400 antes do
processamento** — eventos de update/create/delete ficaram perdidos na janela.

- **Hotfix aplicado** (PR #81, commit `750536e`): `object_id_str`/`owner_id_str` aceitos como
  opcionais em `src/services/webhook-validation.ts`, com teste de regressão
  (atividade `21045467482`) em `tests/unit/services/webhook-validation.test.ts`.
- **O que o hotfix NÃO cobre** (escopo deste plano):
  - `.strict()` continua ativa → próximo campo novo do Strava derruba o webhook de novo;
  - os campos string são **descartados** — `src/pages/api/webhook.ts` usa só os numéricos
    (arredondados > 2^53) em replay key, busca na API e comparações;
  - o REST (`id_str`) nunca é lido; tipos `number` por todo o código.

## 2. Decisões (confirmadas pelo usuário em 30/11/2026)

| # | Decisão | Estado |
|---|---|---|
| D1 | Tipo canônico `StravaId = string` | **confirmada** |
| D2 | Normalização **lazy nas fronteiras** (opção A) + helper `sameStravaId` nas comparações — sem rebuild de cache | **confirmada (A)** |
| D3 | Identidade canônica = `*_str` do webhook / `id_str` do REST; `String(number)` só como fallback; `String(Number(id))` só como reconciliação de legado | **confirmada** (substitui o alias arredondado da v1) |
| D5 | Relaxar `.strict()` → `z.looseObject` + log de campos desconhecidos | **confirmada pelo incidente** |
| D6 | Contratos Zod transicionais aceitando `string \| number` com `.transform(String)` | **confirmada** — limpeza executada na F7: interior estrito (`StravaId`); fronteira do Strava permanece tolerante por design (docs do webhook seguem defasados) |
| — | Corrigir bug latente `updateStatistics(strava, athlete.id)` em `src/pages/api/dashboard.ts:46` (usar o `athleteId` da sessão) | **confirmada — incluída na Fase 6** |

Ponto de decisão v1 (1) — "esperar o Strava confirmar `object_id_str` no webhook" — **resolvido**:
o campo existe em produção.

## 3. Invariantes (não negociáveis)

1. **Id exato sempre que houver forma string**: URL da API (`/activities/{id}`), comparações e
   chaves novas usam a forma string; o número só entra onde o dado legado já é number
   (chaves Redis escritas no login — convertem juntas na Fase 2).
2. **Nunca misturar tipos em comparação sem helper**: `sameStravaId(a, b)` = `String(a) === String(b)`
   em todo sítio que compara id com id (`===` e `Map<number>` quebram com mistura).
3. **Chaves Redis são estáveis**: `${number}` e `${string}` produzem o mesmo template para ids
   ≤ 2^53 — migrar o tipo da chave não renomeia dado legado (teste de equivalência obrigatório).
4. **Tolerância a campos novos**: o validador do webhook nunca rejeita por campo desconhecido;
   campos desconhecidos são logados.
5. **Arredondamento é sinalizado**: `strava_id_unsafe_total` incrementa quando um id numérico
   perde precisão ou a forma string falta.

## 4. Fases

### Fase 0 — Dimensionar o incidente e instrumentar
- [x] Consultar `webhook_validation_failed_total` (Redis: `metrics:counter:webhook_validation_failed_total`)
      — **168 falhas acumuladas** vs **2.725 eventos processados** (1.695 create / 994 update /
      36 delete). Isolar a janela exata do incidente requer `vercel logs` (CLI não disponível
      no ambiente de dev).
- [x] Adicionar contador `strava_id_unsafe_total` em `src/services/metrics.ts`
      (labels `reason=webhook_missing_id_str|webhook_number_rounded`, incrementado no webhook).
- **Aceite**: contador publicado; magnitude do incidente documentada ✅

### Fase 1 — Webhook: id canônico + tolerância *(imediata)* — **CONCLUÍDA em 30/11/2026**
- [x] `src/services/webhook-validation.ts`:
  - `.strict()` → `z.looseObject(...)` (Zod 4) + log de campos desconhecidos no parse;
  - `object_id`/`owner_id` → `z.union([z.number().int().positive(), z.string().regex(/^\d+$/)])`.
- [x] `src/services/strava-ids.ts` (novo): `sameStravaId`, `webhookObjectId`,
      `webhookOwnerId`, `webhookOwnerIdNumber` — módulo puro, exercitado de verdade nos
      testes de integração (o `webhook-validation` é mockado nesses testes).
- [x] `src/pages/api/webhook.ts`: replay key canônica; `activityId` string exata na busca à
      API; `athleteId` number nas chaves Redis/token; delete com `sameStravaId`;
      incremento de `strava_id_unsafe_total`.
- [x] `src/services/activity.ts`: `fetchStravaActivity(activityId: string | number, ...)`
      com cast único documentado (`/activities/${id}` interpola texto).
- [x] `src/services/email.ts`: `WebhookErrorContext.objectId` → `string | number`.
- [x] Testes: retrocompat só-number, id > 2^53 exato na API, campo desconhecido não derruba,
      `object_id` string aceito, delete com tipos misturados, métricas de unsafe-id
      (+17 testes — total 551).
- **Aceite**: `yarn validate` verde ✅; regressão `21045467482` mantida ✅

### Fase 2 — Contratos e sessão transicionais — **CONCLUÍDA em 30/11/2026**
- [x] `src/services/strava-ids.ts`: tipos canônicos `StravaId = string` (D1) e transitório
      `StravaIdInput = string | number` (D6).
- [x] `src/contracts/api.ts`: `SaveTokensRequestSchema.athleteId` → `number | string numérico`
      com `.transform(String)` (normaliza na fronteira); `UnrecognizedCode.activityId` →
      `StravaIdInput`; `RemoteStorageKeySchema` verificado 64-bit (19 dígitos passam — teste).
- [x] `src/server/session.ts`: `Number(raw)` → normalização para `StravaId` (`String(raw)` +
      `^\d+$` + `> 0`); `resolveStravaSession` devolve string canônica e **preserva id > 2^53**.
- [x] `src/server/auth.ts`: `AuthenticatedNextApiHandler.athleteId: StravaId`.
- [x] `src/services/strava-auth.ts`: `getAthleteAccessToken`/`saveStravaAuth`/`refreshStravaToken`/
      `StravaSessionNotFoundError` → `StravaIdInput`.
- [x] `src/config/index.ts` `REDIS_KEYS`: params → `StravaIdInput` (template idêntico p/ ≤ 2^53).
- [x] Serviços na fronteira do caminho protegido (thresholds, unrecognized-codes, statistics,
      activity, athlete, strava-client) → `StravaIdInput` (D6, typecheck-guided).
- [x] Normalizações forçadas pela mistura: `statisticsFlights` e `storedById`/`reportedActivityIds`
      viraram chaves `String(...)` (equivalência `sameStravaId`, sem arredondar);
      guard de `thresholds.ts` reescrito (`Number.isFinite` rejeitaria string válida).
- [x] Testes atualizados para a sessão string (+1 assertion de preservação > 2^53) e
      **critério de aceite**: `tests/unit/config/index.test.ts` (equivalência das 10 chaves
      por atleta + dígitos exatos > 2^53) e `tests/unit/contracts/api.test.ts` (transform +
      allowlist 64-bit). Total: **578 testes**.
- **Aceite**: typecheck limpo ✅; teste de equivalência de chave Redis
  (`REDIS_KEYS.activities('123') === REDIS_KEYS.activities(123)`) ✅; `yarn validate` verde ✅.

> Nota de desvio controlado: o plano dizia `→ StravaId` (string estrito) em strava-auth e
> REDIS_KEYS; adotou-se `StravaIdInput` (união transitória D6) nessas funções para manter o
> webhook (Fase 1, ainda number) e os chamadores legados compilando sem mudança de runtime —
> o aperto para `StravaId` puro acompanha as Fases 3–4, sítio a sítio.

### Fase 3 — Ingestão REST com `id_str` — **CONCLUÍDA em 30/11/2026**
- [x] Augmentação `declare module 'strava'` (`src/types/strava.d.ts`): `id_str?: string` em
      `SummaryActivity`, `DetailedActivity`, `MetaAthlete`, `SummaryAthlete`, `DetailedAthlete`
      (todas re-exportadas pelo pacote → interfaces augmentáveis).
- [x] `stravaIdOf(a) = a.id_str ?? String(a.id)` (`strava-ids.ts`) + `stravaApiId()`/
      `getActivityByIdExact()` em `strava-sdk.ts` — **único cast isolado do projeto**
      (substitui o cast inline do `fetchStravaActivity`, Fase 1).
- [x] Ingestão:
      - `authorize.tsx`: token exchange → `stravaIdOf(athlete)` → saveTokens **e** sessão
        gravam o id **exato**;
      - `activity.ts`: detail fetch de `getActivities` recebe o id exato na URL;
        leitura do cache em `verifyIfHasAnyActivities` com `stravaIdOf` (lockstep com o
        escritor da sessão);
      - `athlete.ts getAthleteStats`: cache e `getStats` (URL) com o id canônico.
- **Aceite**: teste com resposta REST simulando id > 2^53 grava o **exato** ✅ —
  `tests/integration/authorize.test.ts` (`id: 9007199254740992` + `id_str: '9007199254740993'` →
  registro da sessão e payload em `saveTokens` com `'9007199254740993'`); +
  `stravaIdOf` unitário e detail fetch com URL exata (`activity.test.ts`). **583 testes.**

> **Escopo estreitado (e por quê)**: o item "choke point `processActivities`" gravar o id
> string canônico no `ActivityBase` **ficou para a Fase 4** — escrever string sem antes
> converter as comparações (`updateActivityInArray` usa `===`, `mergeActivities` usa
> `Map<number>`) duplicaria atividades contra o dado legado number, que é exatamente o que o
> teste de aceite da Fase 4 ("dois formatos: sem duplicar") cobre. Aqui a gravação exata é
> exercida pela **sessão** (acceptance acima).
>
> **Assimetria latente documentada**: o webhook ainda deriva identidade com
> `webhookOwnerIdNumber` (arredondado) enquanto o login grava a forma exata — para ids ≤ 2^53
> (todos os reais de hoje) o texto da chave é idêntico; a Fase 4 converte o leitor para
> `webhookOwnerId` e a Fase 6 remove o helper.

### Fase 4 — Persistência e comparações (D2 = A)
- [x] `Map<number>` → `Map<string>`: `src/services/utils.ts` (`mergeActivities`),
      `src/services/statistics.ts` (`mergeForRecompute` + `startIds` +
      `logMergeDivergence` — o dedupe do refresh :249-256 já era `String` desde a F2).
- [x] `sameStravaId` em todas as comparações: `utils.ts` (`updateActivityInArray`),
      `webhook.ts` (delete — desde a F1); `activity.ts` (linhas v1 :84,:130) não tem
      mais comparação de id — o fetch interno usa o id exato.
- [x] Fronteira de escrita: `getActivities` push com `stravaIdOf(activity)`;
      `updateActivityInArray` normaliza a entrada com `stravaIdOf` (cobre o
      `processActivity` do webhook, `id_str` incluso) e grava a string canônica.
- [x] Leitor do webhook exato: `webhookOwnerIdNumber` → `webhookOwnerId` nos 3 pontos
      (`webhook.ts` main/handleActivityEvent/handleAthleteEvent) + widen de
      `enforceWebhookRateLimit` e `WebhookErrorContext.athleteId` para
      `StravaIdInput`/`string | number`. `webhookOwnerIdNumber` fica na Fase 6 (F6).
- [x] Derivados do tipo: `ActivityBase.id: StravaIdInput` (união — cache legado em
      `number` × escrita nova em `string`), `RawUnresolvedCase.activityId` → união.
- **Aceite**: integração webhook+storage com id > 2^53 em dois formatos (legado number + novo
      string): sem duplicar, sem falhar delete.
      - webhook (real): delete com storage misto `[{id: 111}, {id: '9007199254740993'}]` ×
        evento string → remove o certo e preserva o outro (test existente, re-verificado);
        update >2^53 busca `fetchStravaActivity` com o id exato.
      - storage (real): `updateActivityInArray` number × string → 1 entrada; `id_str` >2^53
        preservado; `mergeActivities` e `mergeForRecompute` deduplicam os dois formatos
        (4 testes novos) — 587 testes, `yarn validate` exit=0.

### Fase 5 — Frontend
- [x] `src/components/Stats.tsx` (link do banner, sessionStorage leitura/escrita) — ids
      como string: **nenhuma mudança de código foi necessária no Stats.tsx** — o JSON
      round-trip preserva a string, o href monta por template e os consumidores só
      fazem truthiness. O produtor do payload mudou:
      - `src/pages/api/dashboard.ts`: `athlete.id` → `athleteId` da sessão (string
        canônica exata desde a F2/F3 — o `athlete.id` do REST é number e, acima de
        2^53, vem arredondado do JSON.parse). `/api/app/dashboard` é re-export.
      - `src/contracts/api.ts`: `DashboardAthlete.id` → `StravaIdInput`.
- [x] Gate: nenhum `Number(` de id no client (grep). Auditoria: `scrollY` (modal),
      `cacheTime` (timestamp), input de threshold (valor km/h), status HTTP
      (`apiClient`) e o refine de `RemoteStorageKeySchema` (só booleano — o valor
      não propaga); zero conversões de id Strava no client.
- **Aceite**: rota do dashboard com sessão `9007199254740993` × REST
      `id: 9007199254740992` responde `athlete.id: '9007199254740993'` (exato, nunca o
      arredondado); banner linka `activities/9007199254740993` com a string —
      589 testes, `yarn validate` exit=0. Cache antigo no sessionStorage (number)
      segue válido: sem migração (só truthiness).

### Fase 6 — dashboard.ts + reconciliação do incidente
- [x] Corrigir `src/pages/api/dashboard.ts` (linha 85 — a linha mudou desde a análise) →
      `updateStatistics(strava, athleteId da sessão)` em vez de `athlete.id` da resposta.
- [x] Remoção do `webhookOwnerIdNumber` (helper + testes, incl. o marcado OBSOLETO desde a
      F3) — os 3 leitores já usavam `webhookOwnerId` desde a F4.
- [x] Auditoria one-off: atividades deletadas entre ~10/11 e 27/11 podem estar órfãs (o sync
      full faz UNION em `mergeActivities` e não remove) — GET por id na API → 404 remove.
      - Ferramenta: `scripts/audit-orphan-activities.mjs` — dry-run é o padrão; a listagem
        paginada só filtra candidatos (barato) e a decisão é sempre o GET individual
        (200 mantém, 404 remove, qualquer outro status aborta); id number > 2^53 nunca é
        removido (não confirmável); `--apply` re lê sob o lock `strava:lock:activities`
        e remove só os ids órfãos (escrita do webhook no meio-tempo não se perde).
        Uso: `node --env-file=.env scripts/audit-orphan-activities.mjs [--athlete=<id>] [--apply]`.
      - **Executada em 30/11/2026 (dry-run)**: 6 atletas com token auditados →
        **0 atividades órfãs** (principal: 1221 cacheadas × 1655 vivas; 0 candidatas em
        todos) — nada a remover, `--apply` não foi necessário. O cache `21516109` (sem
        token desde ago) não é auditável e ficou de fora.

### Fase 7 — Rollout, monitoramento e limpeza *(executada em 01/12/2026; janela em curso)*

- [x] **Rechecagem documental (01/12/2026)**:
  - **Changelog REST** (`developers.strava.com/docs/changelog`): 13/11/2026 — "Add `id_str`
    to Activities and Athletes" ✓ documentado. Nota adicional relevante (01/06/2026): a
    base URL da API muda de `www.strava.com/api/v3` para `https://api-v3.strava.com`,
    **disponível a partir de 04/01/2027** → novo item de vigilância, fora do escopo 64-bit.
  - **Docs do webhook** (`developers.strava.com/docs/webhooks`): `object_id`/`owner_id`
    seguem documentados só como "long integer"; `object_id_str`/`owner_id_str` **não são
    citados** em nenhum lugar dos docs (o payload já os traz desde ~27/11/2026) → docs
    continuam defasados → a união `number | string` do `WebhookIdSchema` é **postura
    permanente de fronteira**, não transitória a remover — D6 se aplica só ao interior.
  - **SDK `strava` (rfoel/strava)**: npm `latest` = **3.1.0** (06/10/2025, sem `id_str`);
    o 4.0.0 (18/05/2026, rewrite com tipos gerados do OpenAPI) existe só no GitHub —
    nunca publicado no npm → augmentação local `src/types/strava.d.ts` **permanece**
    (vigiar publicação de versão regenerada pós-13/11/2026).
  - **`node-strava/node-strava-v3` #211**: **aberta** (17/11/2026, bug, sem assignee/PR) —
    referência do estado da comunidade; sem ação.
- [x] **Limpeza D6 (01/12/2026)** — executada **antes do fecho da janela** de propósito:
  o aperto é neutro em runtime (chaves idênticas ≤ 2^53, backfill comportamentalmente
  equivalente) e a janela passa a observar o estado **final**.
  - **Backfill de dados** (`scripts/backfill-activity-ids.mjs`, dry-run → `--apply`):
    7 atletas, **4607 atividades + 1 relatório** convertidos `number → string`,
    **0 inseguros** (> 2^53), totais/`lastUpdated` preservados, 8 backups em
    `/tmp/opencode/strava-backfill/`. Cobriu também o cache `21516109` (sem token —
    a conversão não depende da API do Strava).
  - **Aperto de tipos**: `StravaIdInput` removido de todo o interior (`REDIS_KEYS`,
    `strava-auth`, `activity`, `statistics`, `thresholds`, `unrecognized-codes`,
    `noteCodes`, `session`, `strava-client`, `athlete`, `strava-sdk`, `webhook`,
    `email`, contratos) — sobra `StravaIdInput` **só nas fronteiras**: definição +
    `stravaIdOf`/`sameStravaId`, `updateActivityInArray` (wire REST) e
    `WebhookIdSchema` (wire webhook).
  - **Contratos**: `SaveTokensRequestSchema.athleteId` estrito (`z.string().regex`) —
    cliente é nosso e faz deploy atômico, o number legado de bundle antigo é rejeitado;
    `UnrecognizedCode.activityId` e `DashboardAthlete.id` → `StravaId`.
  - **Testes da transição aposentados**: equivalência number×string das chaves (F2)
    virou "chave legada sem aspas"; o teste de "formatos mistos" (F4) saiu — premissa
    eliminada pelo backfill. `stravaApiId` (cast exigido pela tipagem do SDK 3.1.0) e os
    helpers de fronteira (`stravaIdOf`, `webhookObjectId`/`OwnerId`, `sameStravaId`)
    permanecem por design (D2=A) — 585 testes, `yarn validate` exit=0.
- [~] **Janela de observação (iniciada ~28/11/2026; fecho previsto ≥ 31/12/2026)** —
  baseline lido em **01/12/2026** direto do Redis de produção (`metrics:counter:*`;
  o endpoint `/api/metrics` exige o `INTERNAL_API_TOKEN` de produção, indisponível
  localmente):
  - `strava_id_unsafe_total`: **chave ausente = 0** desde a instrumentação (F0);
  - `webhook_validation_failed_total`: **168** (histórico do incidente de 27/11 —
    contador cumulativo que não zera; a janela exige **delta 0**, i.e. seguir 168 no fecho);
  - `webhook_events_total`: 3131 eventos (create 1701 / update 994 / delete 36) —
    fluxo saudável;
  - `getStats` 404: sem métrica dedicada — checar nos logs da Vercel no fecho.
  **Fecho (F7b)**: reler os contadores em ≥ 31/12/2026 e assinar o aceite.
- **Aceite**: zero ids number nas bordas ✓ (tipos + fronteiras); métrica zerada por 30
  dias → pendente do fecho da janela (≥ 31/12/2026).

## 5. Cronograma

| Janela | Fases |
|---|---|
| 30/11/2026 | F0–F6 executadas (PRs #84, #85, #87, #88, #89, #90) |
| 01/12/2026 | F7: rechecagem documental + limpeza D6 (backfill + aperto) |
| Dez/2026 | janela de observação — fecho ≥ 31/12/2026 (F7b) |
| Jan–Mai/2027 | folga; vigilância de publicações (SDK, docs, base URL 04/01/2027) até 01/06/2027 |

## 6. Riscos monitorados

- **Novo campo no webhook** → mitigado pela Fase 1 (`looseObject` + log).
- **Docs/changelog do Strava nunca atualizados** → Fase 1 aceita os dois formatos de id.
- **SDK sem `id_str` publicado** → augmentação local removível quando o pacote publicar
  (vigiar `rfoel/strava` e `node-strava/node-strava-v3` #211). **Estado em 01/12/2026**:
  npm `latest` = 3.1.0 (sem `id_str`); 4.0.0 só no GitHub (mai/2026, pré-`id_str`);
  #211 aberta — augmentação permanece.
- **Base URL da API mudando** → changelog 01/06/2026: `https://api-v3.strava.com`
  disponível a partir de **04/01/2027** (fora do escopo 64-bit — vigiar).
- **Eventos perdidos no incidente** → Fase 6 (reconciliação de deletes; updates/títulos são
  restaurados pelo sync full) — auditoria executada em 30/11/2026: **0 órfãs**.

## 7. Status

- [x] v1 (17/11): análise de impacto e fases iniciais
- [x] Hotfix incidente (27/11, PR #81): validador aceita `object_id_str`/`owner_id_str`
- [x] **F0 + F1 (30/11/2026)**: `strava_id_unsafe_total`, webhook tolerante (`looseObject`),
      ids canônicos (`strava-ids.ts`), `fetchStravaActivity` com id exato, delete com
      `sameStravaId`, fix do `dashboard.ts` — `yarn validate` verde (551 testes) —
      **PR #84 merged**
- [x] **F2 (30/11/2026)**: tipos `StravaId`/`StravaIdInput`, sessão/auth em string canônica,
      contratos transicionais, `REDIS_KEYS` unificado + teste de equivalência (578 testes,
      `yarn validate` verde)
- [x] **F3 (30/11/2026)**: augmentação `id_str` no SDK, `stravaIdOf`, cast isolado
      `stravaApiId`/`getActivityByIdExact`, ingestão exata (sessão/saveTokens, detail fetch,
      stats) — 583 testes, `yarn validate` verde; gravação em `ActivityBase` adiada p/ F4
      (nota na seção da Fase 3)
- [x] **F4 (30/11/2026)**: `ActivityBase.id` → `StravaIdInput` + fronteira de escrita
      canônica (`stravaIdOf` no push do `getActivities` e em `updateActivityInArray`),
      `sameStravaId` nas comparações, `Map`/`Set` de atividade em `String(id)`
      (`mergeActivities`, `mergeForRecompute`, `logMergeDivergence`), leitor do webhook
      exato (`webhookOwnerId` ×3 + widen do rate limit) — aceite "dois formatos sem
      duplicar" coberto (4 testes novos), 587 testes, `yarn validate` exit=0 —
      **PR #88 merged**
- [x] **F5 (30/11/2026)**: payload do dashboard com `athlete.id` string canônica da
      sessão (nunca o number arredondado do REST), contrato
      `DashboardAthlete.id: StravaIdInput`, gate de `Number(` no client auditado
      (zero ids), link do banner com id string — 589 testes, `yarn validate` exit=0 —
      **PR #89 merged**
- [x] **F6 (30/11/2026)**: remoção do `webhookOwnerIdNumber`, script de auditoria
      one-off (`scripts/audit-orphan-activities.mjs`) **executado em produção: 6
      atletas auditados, 0 atividades órfãs** (nada a remover; cache `21516109` sem
      token ficou de fora) — 586 testes, `yarn validate` exit=0
- [~] **F7a (01/12/2026)**: rechecagem documental + limpeza D6 executadas — backfill
      (`scripts/backfill-activity-ids.mjs`: 4607 atividades + 1 relatório, 0 inseguros,
      8 backups), aperto `StravaIdInput → StravaId` em todo o interior, contratos
      estritos, testes da transição aposentados — 585 testes, `yarn validate` exit=0;
      **janela de observação em curso** (baseline 01/12 no Redis de produção:
      unsafe=0, validation_failed=168) — fecho ≥ 31/12/2026 (F7b)
