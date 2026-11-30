#!/usr/bin/env node
/**
 * Auditoria one-off de atividades órfãs — plano 64-bit, Fase 6.
 *
 * Contexto: entre ~10/11 e 27/11/2026 a validação do webhook quebrou e
 * eventos de `delete` foram descartados. O caminho de create faz UNION
 * (`mergeActivities`) e não remove, então atividades deletadas no Strava
 * nessa janela podem seguir no cache `strava:activities:<athleteId>`.
 *
 * Regra de remoção (plano): **GET por id na API → só 404 remove**. O list
 * paginado (`/athlete/activities`) serve apenas como filtro barato de
 * candidatos — a decisão final é sempre o GET individual: 200 mantém,
 * 404 remove e qualquer outro status ABORTA (nunca remove sem 404).
 * Id em `number` não-safe (> 2^53, legado com dígito perdido) não é
 * confirmável com segurança → reportado como "revisão manual", nunca
 * removido.
 *
 * Uso:
 *   node --env-file=.env scripts/audit-orphan-activities.mjs [--athlete=<id>] [--apply]
 *
 *   dry-run (padrão): só relata os órfãos confirmados.
 *   --apply: remove do cache sob o lock de escrita das activities (o mesmo
 *            `strava:lock:activities:<id>` do app) e re lê a base antes de
 *            gravar — escrita do webhook no meio-tempo não se perde.
 *
 * Env exigida (em `.env`): UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN,
 * CLIENT_ID, CLIENT_SECRET.
 *
 * Rate limit: 100 leituras/15min por aplicativo (reset às :00/:15/:30/:45).
 * O script respeita a MESMA janela do app com folga de 10 pedidos, para não
 * starvationar o sync do painel enquanto roda.
 */
import { Redis } from '@upstash/redis';

const STRAVA_API = 'https://www.strava.com/api/v3';
const OAUTH_TOKEN_URL = 'https://www.strava.com/oauth/token';
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_BUDGET_PER_WINDOW = 90; // 100 do Strava − folga p/ o app
const PER_PAGE = 200;
const LOCK_TTL_SECONDS = 30;
const LOCK_WAIT_MS = 10_000;
const LOCK_POLL_MS = 100;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ——— Argumentos e env ———

const args = process.argv.slice(2);
const athleteArg = args.find((a) => a.startsWith('--athlete='));
const apply = args.includes('--apply');
let athleteId = athleteArg ? athleteArg.slice('--athlete='.length).trim() : null;

if (athleteId !== null && !/^\d+$/.test(athleteId)) {
  console.error(`--athlete inválido: "${athleteId}" (esperado dígitos)`);
  process.exit(2);
}

for (const name of [
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'CLIENT_ID',
  'CLIENT_SECRET',
]) {
  if (!process.env[name]) {
    console.error(`Env ausente: ${name} (rode com --env-file=.env)`);
    process.exit(2);
  }
}

const redis = Redis.fromEnv();

// ——— Rate limit (mesma janela do app: :00/:15/:30/:45) ———

let windowReads = 0;

function secondsToNextWindow(now = Date.now()) {
  let next = Math.ceil(now / RATE_WINDOW_MS) * RATE_WINDOW_MS;
  if (next === now) next += RATE_WINDOW_MS;
  return Math.max(1, Math.round((next - now) / 1000));
}

async function waitNextWindow(reason) {
  const wait = secondsToNextWindow();
  console.log(`  … ${reason}: aguardando ${wait}s até a próxima janela`);
  await sleep((wait + 2) * 1000);
  windowReads = 0;
}

async function stravaGet(path, accessToken) {
  const url = path.startsWith('http') ? path : `${STRAVA_API}${path}`;
  let rateRetries = 0;
  let serverRetries = 0;
  for (;;) {
    if (windowReads >= RATE_BUDGET_PER_WINDOW) {
      await waitNextWindow('orçamento da janela esgotado');
    }
    windowReads += 1;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (res.status === 429 && rateRetries < 3) {
      rateRetries += 1;
      await waitNextWindow('429 do Strava');
      continue;
    }
    if (res.status >= 500 && serverRetries < 3) {
      serverRetries += 1;
      await sleep(1000 * 2 ** serverRetries);
      continue;
    }
    return res;
  }
}

// ——— Token (mesmo shape/gravacao do saveStravaAuth) ———

async function getAccessToken() {
  let raw = await redis.get(AUTH_KEY(athleteId));
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = null;
    }
  }
  if (!raw || typeof raw !== 'object' || !raw.refreshToken) {
    throw new Error(
      `Sem token para o athlete ${athleteId} (chave strava:auth:${athleteId})`,
    );
  }

  const expiresAt = typeof raw.expiresAt === 'number' ? raw.expiresAt : 0;
  if (raw.accessToken && Date.now() < expiresAt * 1000 - 60_000) {
    return raw.accessToken;
  }

  const res = await fetch(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: process.env.CLIENT_ID,
      client_secret: process.env.CLIENT_SECRET,
      refresh_token: raw.refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) {
    throw new Error(`Refresh do token falhou: HTTP ${res.status}`);
  }
  const t = await res.json();
  // Persiste como o app faz (setex 90d, JSON) — se o Strava rotacionar o
  // refresh_token e não gravarmos, o app perde a sessão.
  const auth = {
    ...raw,
    refreshToken: t.refresh_token ?? raw.refreshToken,
    accessToken: t.access_token,
    expiresAt: t.expires_at,
    lastUpdated: Math.floor(Date.now() / 1000),
  };
  await redis.setex(AUTH_KEY(athleteId), 90 * 24 * 3600, JSON.stringify(auth));
  console.log('  token expirado → refresh feito e persistido');
  return auth.accessToken;
}

function AUTH_KEY(id) {
  return `strava:auth:${id}`;
}

function ACTIVITIES_KEY(id) {
  return `strava:activities:${id}`;
}

function ACTIVITIES_LOCK_KEY(id) {
  return `strava:lock:activities:${id}`;
}

// ——— Cache ———

async function readStoredActivities() {
  let stored = await redis.get(ACTIVITIES_KEY(athleteId));
  if (typeof stored === 'string') {
    try {
      stored = JSON.parse(stored);
    } catch {
      stored = null;
    }
  }
  const activities = Array.isArray(stored?.activities) ? stored.activities : null;
  if (!activities) {
    throw new Error(
      `Cache vazio/ilegível em ${ACTIVITIES_KEY(athleteId)} — nada a auditar`,
    );
  }
  return { stored, activities };
}

/**
 * Id exato e seguro para o GET de confirmação: string canônica (F4) ou
 * number legado ≤ 2^53. Number > 2^53 veio arredondado do JSON antigo —
 * o GET nele poderia 404 uma atividade VIVA; nunca remove, só reporta.
 */
function exactIdOf(activity) {
  if (typeof activity.id === 'string') {
    return /^\d+$/.test(activity.id) && activity.id !== '0'
      ? activity.id
      : null;
  }
  if (Number.isSafeInteger(activity.id) && activity.id > 0) {
    return String(activity.id);
  }
  return null;
}

// ——— Listagem (filtro barato de candidatos) ———

async function fetchAliveIds(accessToken) {
  const alive = new Set();
  for (let page = 1; ; page += 1) {
    const res = await stravaGet(
      `/athlete/activities?per_page=${PER_PAGE}&page=${page}`,
      accessToken,
    );
    if (!res.ok) {
      throw new Error(`Listagem de atividades: HTTP ${res.status} (página ${page})`);
    }
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    for (const summary of batch) {
      alive.add(summary.id_str ? String(summary.id_str) : String(summary.id));
    }
    if (batch.length < PER_PAGE) break;
  }
  return alive;
}

// ——— Confirmação por id (a regra do plano: só 404 remove) ———

async function confirmOrphans(candidates, accessToken) {
  const orphans = [];
  const aliveKept = [];
  const unverifiable = [];
  for (const activity of candidates) {
    const exactId = exactIdOf(activity);
    if (!exactId) {
      unverifiable.push(activity);
      continue;
    }
    const res = await stravaGet(`/activities/${exactId}`, accessToken);
    if (res.status === 404) {
      orphans.push(activity);
    } else if (res.status === 200) {
      aliveKept.push(activity); // vivo — a listagem truncou/errou
    } else {
      // 401/403/5xx/… — aborta SEM remover: sem 404 não há órfão provado.
      throw new Error(
        `GET /activities/${exactId} respondeu ${res.status} — abortando sem remover`,
      );
    }
  }
  return { orphans, aliveKept, unverifiable };
}

// ——— Remoção (--apply): lock + re-leitura + filtro ———

async function removeOrphans(orphanIds) {
  const lockKey = ACTIVITIES_LOCK_KEY(athleteId);
  let acquired = Boolean(await redis.set(lockKey, '1', { nx: true, ex: LOCK_TTL_SECONDS }));
  const start = Date.now();
  while (!acquired && Date.now() - start < LOCK_WAIT_MS) {
    await sleep(LOCK_POLL_MS);
    acquired = Boolean(await redis.set(lockKey, '1', { nx: true, ex: LOCK_TTL_SECONDS }));
  }
  if (!acquired) {
    throw new Error(
      'Lock de activities ocupado além do teto — abortando (nada foi gravado)',
    );
  }
  try {
    // Re lê sob o lock: remove SÓ os ids órfãos do estado fresco, então uma
    // escrita do webhook que chegou durante a auditoria não se perde.
    const { stored, activities: current } = await readStoredActivities();
    const orphanSet = new Set(orphanIds);
    const filtered = current.filter((a) => !orphanSet.has(String(a.id)));
    const removed = current.length - filtered.length;
    if (removed > 0) {
      await redis.set(ACTIVITIES_KEY(athleteId), {
        ...stored,
        activities: filtered,
      });
    }
    return removed;
  } finally {
    await redis.del(lockKey);
  }
}

// ——— Descoberta do atleta (quando --athlete não é passado) ———

async function discoverAthleteId() {
  const keys = await redis.keys('strava:activities:*');
  const ids = [
    ...new Set(
      keys.map((k) => String(k).split(':')[2]).filter((p) => /^\d+$/.test(p)),
    ),
  ];
  if (ids.length === 1) return ids[0];
  if (ids.length === 0) {
    throw new Error('Nenhuma chave strava:activities:* encontrada no Redis');
  }
  throw new Error(
    `Vários atletas no cache (${ids.join(', ')}) — passe --athlete=<id>`,
  );
}

// ——— Main ———

function formatActivity(activity) {
  const id = typeof activity.id === 'string' ? activity.id : String(activity.id);
  return `${id}  ${activity.start_date_local ?? '?'}  ${activity.name ?? '(sem nome)'}`;
}

async function main() {
  if (!athleteId) {
    athleteId = await discoverAthleteId();
    console.log(`Atleta detectado: ${athleteId}`);
  }

  const { stored, activities } = await readStoredActivities();
  console.log(`Cache: ${activities.length} atividades (lastUpdated=${stored.lastUpdated ?? '?'})`);

  if (activities.length === 0) {
    console.log('Nada a auditar.');
    return;
  }

  const accessToken = await getAccessToken();
  const alive = await fetchAliveIds(accessToken);
  console.log(`Strava listou ${alive.size} atividades vivas (janela usada: ${windowReads} leituras)`);

  const candidates = activities.filter((a) => !alive.has(String(a.id)));
  console.log(`Candidatas a órfãs (fora da listagem): ${candidates.length}`);

  const { orphans, aliveKept, unverifiable } = await confirmOrphans(
    candidates,
    accessToken,
  );

  console.log('\n——— Resultado ———');
  console.log(`Confirmadas 404 (órfãs): ${orphans.length}`);
  for (const a of orphans) console.log(`  - ${formatActivity(a)}`);
  console.log(`Mantidas (GET 200 — vivas): ${aliveKept.length}`);
  for (const a of aliveKept) console.log(`  - ${formatActivity(a)}`);
  console.log(`Revisão manual (id number > 2^53, não confirmável): ${unverifiable.length}`);
  for (const a of unverifiable) console.log(`  - ${formatActivity(a)}`);

  if (orphans.length === 0) {
    console.log('\nNenhuma órfã — cache consistente com o Strava.');
    return;
  }

  if (!apply) {
    console.log(
      `\nDry-run: nada foi removido. Rode de novo com --apply para remover ${orphans.length} órfã(s).`,
    );
    return;
  }

  const removed = await removeOrphans(orphans.map((a) => String(a.id)));
  console.log(`\n--apply: ${removed} atividade(s) removida(s) do cache.`);
  console.log(
    'Estatísticas/códigos se reconstroem no próximo recompute do painel (sync full já descarta base-only).',
  );
}

main().catch((error) => {
  console.error(`\nFALHOU: ${error.message}`);
  console.error('Nada foi removido (a remoção só acontece com --apply e 404 confirmado).');
  process.exit(1);
});
