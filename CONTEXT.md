# GearLife — Glossário do Domínio

## Entidades Principais

### Athlete (Atleta)

A pessoa que usa o GearLife. Equivalente ao "user" no contexto do app. Identificado por um `athleteId` do Strava. Cada atleta tem:

- **tokens de acesso**: renovados quando expiram (via OAuth e Strava API)
- **bicicletas**: cada bicicleta tem um `gearId` no Strava
- **histórico de atividades**: importado do Strava

**Termos relacionados:**

- "User" = Athlete (sinônimos neste projeto)

---

### Activity (Atividade)

Um passeio ou treino gravado e enviado para o Strava. Sempre tem:

- **tipo de esporte** (`ActivitySportType`): mountain_bike, road, gravel, etc.
- **distância em km**
- **tempo em movimento**
- **data**
- **nome/descrição** (fornecido pelo atleta)
- **nota privada** (optional; usada para marcar componentes que foram mantidos/substituídos)

Uma atividade é processada pelo webhook do Strava → mapeia desgaste de componentes → atualiza estatísticas.

---

### Equipment (Equipamento / Peça)

Um componente físico de uma bicicleta que sofre desgaste e requer manutenção. Exemplos:

- **Consumíveis**: chain (corrente), tires (pneus), tubes (câmaras), lubrification (lubrificação)
- **Serviços**: review (revisão completa), clean (lavagem), suspension review (revisão de suspensão)
- **Partes**: stem (avanço), handlebar (guidão), wheelset (rodas), suspension, shock

Cada equipamento tem:

- **id único** no banco de dados: `'chain'`, `'tires'`, `'lub'`, etc.
- **caption**: rótulo para a nota privada da atividade (e.g., `"lubrificação:"`)
- **show**: nome amigável para o UI (e.g., `"Lubrificação"`)

**Nota importante**: "Equipamento" é também sinônimo de "Gear" em contexto do Strava (bicicleta), mas em GearLife **Equipamento** refere-se ao componente rastreável.

---

### Gear (Bicicleta no Strava)

A bicicleta em si, do ponto de vista da API do Strava. Cada atleta pode ter múltiplas gears.
Cada `Gear` tem um `gearId` e um `distance` total (km rodados).

**Ocultar uma bike:** não existe ocultação dentro do GearLife — a orientação
ao usuário é **aposentar a bike na lista de Equipamentos do Strava**
(Configurações → Meu equipamento → Aposentar). O Strava deixa de retornar
equipamentos aposentados pela API, então `getGears` (`src/services/gear.ts`,
que lê `athlete.bikes` + `athlete.shoes`) deixa de incluí-la; o cache baseline
do atleta tem TTL de 60s. Documentado no README (seção "Removendo uma bike da
lista"), em `/como-funciona` e no FAQ.

**Relacionamento:**

- Uma `Activity` pertence a exatamente um `Gear`
- Um `Gear` tem múltiplos `Equipments` instalados
- Cada `Equipment` acumula distância/tempo via atividades do `Gear`

---

### Statistics (Estatísticas)

Cálculos do desgaste e manutenção de todos os equipamentos de um atleta. Resultado de:

- **Histório de atividades** processadas
- **Equipamentos associados** a cada bicicleta
- **Eventos de manutenção** registrados na nota privada das atividades

Uma estatística por equipamento inclui:

- **distância acumulada** (km)
- **tempo em movimento acumulado** (minutos)
- **data da última manutenção**
- **próxima data de manutenção sugerida** (com base em limites configuráveis)

---

### Maintenance Event (Evento de Manutenção)

Uma ação registrada pelo atleta na nota privada de uma atividade para marcar que ele:

- **Substituiu** um equipamento
- **Realizou limpeza, lubrificação ou revisão**

A nota privada usa um padrão: `"equipment_id"` (e.g., `"chain,lub"` = corrente substituída, lubrificação feita).

Ao processar a atividade, o sistema:

1. Detecta equipamentos mencionados
2. Reseta o contador de desgaste daquele equipamento
3. Registra a data da manutenção

---

### Webhook (Evento do Strava)

Notificações em tempo real do Strava sobre eventos de um atleta. Tipos principais:

- **`activity` (`create` / `update`)**: Uma nova atividade foi criada ou modificada
- **`athlete` (`delete`)**: O atleta pediu para deletar seus dados (GDPR/LGPD compliance)

Cada webhook:

1. Valida a assinatura (`VERIFY_TOKEN`)
2. Deduplica via Redis (TTL de 2h) para evitar reprocessamento
3. Executa a lógica apropriada (atualizar estatísticas, deletar dados, etc.)
4. Registra erros e notifica por email em caso de falha

> **Limitação conhecida:** o Strava pode não disparar `activity/update` quando só a observação privada é editada. O dashboard reconcilia periodicamente uma janela retroativa de atividades; eventos recebidos forçam o recálculo. Se o processamento falhar, o endpoint responde `500` e remove o marcador de replay para permitir nova tentativa.

---

## Conceitos Técnicos Críticos

### Token Refresh com Lock Distribuído

Quando o token de acesso do Strava expira, o sistema:

1. Adquire um lock distribuído no Redis: `strava:lock:refresh:<athleteId>` (SET NX)
2. Verifica se outro processo não fez refresh enquanto aguardava o lock
3. Executa o refresh na API do Strava
4. Persiste o novo token com `setex` (TTL de 90 dias)
5. Libera o lock

**Por quê?** Evitar _cache stampede_: múltiplas requisições do mesmo atleta chegando simultaneamente, todas tentando refazer o token.

---

### Idempotência de Webhooks

Cada evento de webhook é rastreado no Redis com uma chave temporária:

- **Chave**: baseada em `athleteId`, `objectId`, `aspectType`, `eventTime`
- **TTL**: 2 horas
- **Ação**: Se a chave já existe, ignora o evento; em caso de falha no processamento, remove a chave para permitir retry

**Por quê?** O Strava pode reenviar o mesmo evento múltiplas vezes (rede instável, retry policies).

---

### Redis Server-Only

Todo acesso ao Redis ocorre exclusivamente no backend:

- ✅ `src/services/redis.ts`
- ✅ `src/pages/api/*` (rotas de API)
- ❌ Nunca em componentes React client-side
- ❌ Nunca em `src/pages/*` renderizadas no navegador

**Por quê?** Segurança: tokens, sessions e dados sensíveis são armazenados lá.

---

## Fluxo Principal: Do Strava ao GearLife

```
1. Atleta faz uma atividade no Strava
2. Estrava envia webhook → POST /api/webhook
3. GearLife valida assinatura + deduplica
4. GearLife busca o token do atleta (refresh se necessário, com lock)
5. GearLife cria cliente Strava e busca detalhes da atividade
6. Analisa a nota privada → detecta equipamentos mencionados
7. Atualiza estatísticas (distância, tempo, data de manutenção)
8. Persiste estatísticas no Redis
9. Se houver erro → envia email para o atleta
10. Se atleta deletou sua conta → apaga todos os dados do Redis
```

---

## Decisões de Domínio ✅

### Ciclo de Vida de Equipamento

**Decisão: A — Infinito com Resets**

Um equipamento nunca "esgota" permanentemente. O padrão é:

1. Atleta instala o equipamento → contador de desgaste = 0
2. Acumula distância/tempo com as atividades
3. Quando substitui ou faz manutenção → nota privada marca (ex: `"chain"`)
4. Webhook reseta o contador para 0
5. Ciclo recomeça infinitamente

Não há limite máximo de trocas ou ciclos. A sequência é infinita.

---

## Decisões de Domínio Adicionais ✅

### Manutenção (Maintenance)

**Decisão: A — Resets independentes por marcação**

Quando a nota privada de uma atividade contém múltiplas marcações (ex: `"chain,review,lub"`), cada marcação:

- Reseta apenas o contador do `Equipment` correspondente.
- Registra a data da manutenção daquele `Equipment`.

Exemplo: `"chain,review,lub"` resulta em:

- `chain` → contador = 0, última manutenção = data
- `review` → contador = 0, última manutenção = data
- `lub` → contador = 0, última manutenção = data

Não há regras automáticas de dependência entre marcações por esta decisão (ex: `review` NÃO reseta `lub` automaticamente), a menos que a equipe especifique relações explícitas no código (ver `src/services/statistics.ts`).

---

## Termos Ambíguos / Pendentes de Clarificação

- **"Gear"**: Em Strava = bicicleta. Em GearLife = "Equipamento" geralmente. Qual é a convenção preferida?
- **Regras de dependência entre marcações**: **resolvidas** — formalizadas no ADR `docs/adr/0001-equipment-maintenance-dependencies.md` (2026-05-29).

---

## Glossário Expandido — Termos e Artefatos

### Lista de Equipamentos (ids)

Extraído de `src/services/equipment.ts`. Agrupado por tipo (consumíveis, serviços, partes):

- Consumíveis: `lub`, `chain`, `tubes`, `tubeless`, `tires`, `fronttube`, `reartube`
- Serviços: `review`, `clean`, `suspareview`, `shockreview`, `bleed`, `seatpostreview`
- Partes / Componentes: `stem`, `handlebar`, `wheelset`, `frontwheel`, `rearwheel`, `headset`, `hubs`, `pivots`, `brakes`, `frontbrake`, `rearbrake`, `disks`, `frontdisk`, `reardisk`, `calipers`, `levers`, `stis`, `tape`, `grip`, `dropper`, `saddle`, `pedal`, `chain`, `bb`, `cassette`, `crankset`, `powermeter`, `coroa`, `guide`, `frontderailleur`, `rearderailleur`, `pulley`, `rearshifter`, `cables`, `lights`, `frontlight`, `rearlight`, `ebike`, `helmet`, `shoes`, `freehub`

### Formato de Nota Privada

- Atividades sinalizadas: qualquer atividade cujo `name` contenha `*` é inspecionada.
- Marcações: a nota é normalizada (minúsculas e sem acentos — NFD) e casa por substring com o `equipment.id` **e seus sinônimos PT** (`corrente`→`chain`, `lubrificação`→`lub`; ex.: `"chain,lub"`) — matching **case-insensitive** e tolerante a sinônimos (D14).
- A palavra `review` é tratada como palavra isolada com regex `/\breview\b/`.
- **Código não reconhecido (D14):** só vira relato o token que **não** gerou registro de verdade (superstrings como `chainn` registram e ficam mudas). O relato aparece no banner in-app do painel e a mensagem mostra **apenas** o nome da bike e a data — nunca o texto da nota (LGPD). Corrigido no Strava, o auto-refresh (D14.1) some com o caso.

### Semântica de Manutenção

- Quando detectado um `equipment.id` em uma atividade sinalizada, o sistema registra um evento de manutenção com:
  - `equipment.distance` = distância acumulada até o ponto da atividade
  - `equipment.movingTime` = tempo acumulado até a atividade
  - `equipment.date` = `start_date_local` da atividade
- Esse registro permite calcular a distância/tempo desde a última manutenção.

### Regras Especiais (dependências codificadas)

- `tubeless` marca `tubes`, `fronttube`, `reartube` como registrados (ignora câmaras).
- `brakes` marca `frontbrake`/`rearbrake` como registrados (par de pastilhas).
- `suspension` / `shock` marcam `suspareview`/`suspakit` e `shockreview`/`shockkit` como registrados conforme o caso.

### Chaves Redis Principais (`REDIS_KEYS`)

- `strava:auth:<athleteId>` — tokens e auth do atleta
- `strava:activities:<athleteId>` — cache de atividades + `lastUpdated`
- `strava:statistics:<athleteId>` — estatísticas processadas; o snapshot mantém `lastReconciledAt`, independente das gravações de atividades, para reconciliar periodicamente alterações sem webhook
- `strava:equipment-thresholds:<athleteId>` — limites de manutenção por equipamento
- `strava:unrecognized-codes:<athleteId>` — relatório de códigos não reconhecidos (D14; gravado direto via `redis.set`, fora do allowlist do remoteStorage)
- `strava:session:<hash>` — athleteId da sessão (hash do cookie `gl_session`; ver *Sessão do Aplicativo*)
- `strava:lock:refresh:<athleteId>` — lock distribuído para refresh de token

### Idempotência e Rate-limiting de Webhooks

- Replay key: `strava:webhook:seen:<owner_id>:<object_type>:<object_id>:<aspect_type>:<event_time>` (TTL 2h).
- Rate key: `strava:webhook:rate:<athleteId>:<ip>:<window>` (janela por minuto).

### Fluxo de OAuth e Refresh de Token

- `getAthleteAccessToken()` lê `strava:auth`, verifica `expiresAt` e — se expirado — tenta `refreshStravaToken()` com lock `strava:lock:refresh:<athleteId>`.
- Refresh usa retry/backoff e tem fallback caso outro processo trave (ver `src/services/strava-auth.ts`).

### Sessão do Aplicativo (`gl_session`)

- O login (`/api/authorize`) gera um token opaco (`randomBytes(32)`) gravado no Redis como `strava:session:<sha256(token)>` → athleteId (TTL 30 dias) e o envia no cookie HttpOnly `gl_session`. Ver `src/server/session.ts`.
- O cookie sozinho não autentica: `withProtectedAPI` resolve o athleteId **pelo registro no Redis**; `gl_session` sem registro → 401 (sessão encerrada). Falha do Redis → 500, nunca 401 — indisponibilidade não desloga ninguém (§8.6 do plano de usabilidade).
- No cliente, `401` de qualquer endpoint protegido do painel — `/api/app/dashboard` **ou** `/api/app/equipment-thresholds` — encerra a sessão: `signOut()` limpa o estado transitório (modal, erro) e pousa na landing (§8.10/§8.13 do plano). Falhas transitórias e `429` não deslogam.
- `/api/logout` apaga a chave no Redis (revogação em qualquer dispositivo) além de limpar os cookies.
- **Fallback legado removido (VULN-002):** o par `strava_code` + `strava_athleteId` **não é mais aceito** como sessão — era controlável pelo cliente e não tinha validação no servidor, permitindo forjar a identidade de qualquer atleta. `withProtectedAPI` e o GSSP do `/` só enxergam `gl_session`; quem ainda tiver os cookies antigos recebe 401 (ou cai direto na landing) e entra de novo pelo Strava. `authorize`/`logout` continuam limpando os cookies legados remanescentes.

### Métricas (Prometheus-like)

- Métricas principais: `webhook_events_total`, `webhook_validation_failed_total`, `token_refresh_attempts_total`, `token_refresh_success_total`, `token_refresh_failure_total`, `activity_processed_total`, `activity_failed_total`, `email_sent_total`, `email_failed_total`.
- Métricas persistidas em Redis como `metrics:counter:<metricName>` para agregação entre instâncias.

### Endpoints e Rotas Internas Relevantes

- `API_ROUTES` (em `src/config/index.ts`): `/api/authorize`, `/api/remoteStorage`, `/api/save-tokens`, `/api/send-email`.
- Métricas: `GET /api/metrics` (requere `X-Internal-Api-Key`).
- **`POST /api/send-email` é só-por-template (VULN-009)**: o payload é `{ template, params }` (`.strict()`, params só escalares) — sem `to`/`subject`/`html` livres. Assunto, destinatário e HTML saem do registro em `src/services/email-templates.ts` (`webhook-error`, `contact`), com todos os interpolações escapados; destinatário é sempre `NEXT_PUBLIC_CONTACT_EMAIL`. Rate limit de 10/min por Redis (fail-open: Redis fora não silencia a notificação de erro). Chamador legítimo: `sendEmail()` no handler de erro do webhook.
- **IP de origem do webhook (VULN-007, verificado 17/11/2026 — fechado)**: `getClientIp` usa a primeira entrada de `X-Forwarded-For`; teste em produção com header forjado (`1.2.3.4`) logou o IP real do cliente — a Vercel sobrescreve o header inteiro, logo não explorável. Reavaliar **se** sair da Vercel (proxy com append → posição confiável é a última entrada) ou entrar um proxy na frente (Cloudflare etc. → allowlist precisa do IP do proxy). `WEBHOOK_ALLOWED_IPS` vazio = allowlist desligado (comportamento atual).

### Regras de Ingestão de Atividades

- Atividades com `*` no `name` disparam fetch detalhado (`getActivityById`) para recuperar `private_note` e sport type.
- Atividades são ordenadas por `gear_id` e `start_date_local` para cálculo cumulativo correto (ver `createStatistics`).
- Webhooks de atividade forçam o recálculo a partir do cache atualizado, mesmo se os timestamps de atividades e estatísticas coincidirem. Uma reconciliação periódica busca novamente uma janela retroativa configurável (padrões: 15 minutos entre reconciliações e 14 dias de histórico), pois o `after` da API do Strava filtra por data da atividade, não por data de edição. O marco `lastReconciledAt` não é renovado por gravações normais do cache.

### Variáveis de Ambiente Críticas

- `CLIENT_ID`, `CLIENT_SECRET`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `VERIFY_TOKEN`, `WEBHOOK_SUBSCRIPTION_ID`, `RESEND_API_KEY`, `RESEND_EMAIL_FROM`, `INTERNAL_API_TOKEN`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_CONTACT_EMAIL` (veja `Readme.md`).

---

Se quiser, posso: (1) inserir a lista completa formatada dos `Equipments` diretamente no `CONTEXT.md`; (2) transformar as "Regras Especiais" em um ADR; ou (3) criar testes unitários cobrindo marcações como `"chain,lub"`.
