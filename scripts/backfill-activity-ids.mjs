#!/usr/bin/env node
/**
 * Backfill one-off — plano 64-bit, Fase 7 (limpeza D6): converte ids
 * `number` legados para a forma canônica string nos dados persistidos:
 *
 *   - `strava:activities:<athleteId>`        → `activities[].id`
 *   - `strava:unrecognized-codes:<athleteId>` → `codes[].activityId`
 *
 * Por quê: desde a Fase 4 os escritores gravam string, mas o cache legado
 * (pré-virada) ainda guarda `number` — é o que mantém
 * `ActivityBase.id: StravaIdInput` e `UnrecognizedCode.activityId:
 * StravaIdInput` em união. Com este backfill o tipo aperta para `StravaId`
 * sem mentir sobre o dado persistido.
 *
 * Segurança:
 *   - converte APENAS `number` safe-integer (> 0): `String(n)` é exato e o
 *     template `${123}` === `${'123'}` — nenhuma chave Redis é renomeada;
 *   - id `number` > 2^53 (legado arredondado, não recuperável) ABORTA com
 *     exit 1 — revisão manual, nunca é convertido;
 *   - dry-run é o padrão; `--apply` re lê as activities SOB o lock
 *     `strava:lock:activities:<id>` (molde do app) e grava com backup local
 *     do valor original em /tmp/opencode/strava-backfill/;
 *   - `unrecognized-codes` não tem lock próprio: a escrita é best-effort e
 *     o relatório se regenera no próximo recompute — janela de corrida
 *     benigna (anotada aqui de propósito);
 *   - `strava:athlete-cache` NÃO entra: é snapshot do REST (id number) lido
 *     com `stravaIdOf` na fronteira — dado bruto, não legado nosso.
 *
 * Uso:
 *   node --env-file=.env scripts/backfill-activity-ids.mjs [--athlete=<id>] [--apply]
 *
 * Env exigida (em `.env`): UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { Redis } from '@upstash/redis';

const BACKUP_DIR = '/tmp/opencode/strava-backfill';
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

for (const name of ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) {
  if (!process.env[name]) {
    console.error(`Env ausente: ${name} (rode com --env-file=.env)`);
    process.exit(2);
  }
}

const redis = Redis.fromEnv();

const ACTIVITIES_KEY = (id) => `strava:activities:${id}`;
const CODES_KEY = (id) => `strava:unrecognized-codes:${id}`;
const ACTIVITIES_LOCK_KEY = (id) => `strava:lock:activities:${id}`;

// ——— Leitura/escrita ———

async function readJson(key) {
  let value = await redis.get(key);
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      value = null;
    }
  }
  return value ?? null;
}

function backup(key, value) {
  mkdirSync(BACKUP_DIR, { recursive: true });
  const file = `${BACKUP_DIR}/${key.replace(/:/g, '_')}-${Date.now()}.json`;
  writeFileSync(file, JSON.stringify(value, null, 2));
  return file;
}

// ——— Conversão ———

/**
 * Id em number legado → string canônica. `null` = nada a fazer (já string);
 * `{ unsafe: true }` = number > 2^53 (arredondado, não recuperável).
 */
function convertId(id) {
  if (typeof id === 'string') return null;
  if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) {
    return String(id);
  }
  return { unsafe: true };
}

function convertActivities(stored) {
  const stats = { total: 0, converted: 0, unsafe: [] };
  if (!stored || !Array.isArray(stored.activities)) return { stats, changed: false };

  for (const activity of stored.activities) {
    stats.total += 1;
    const result = convertId(activity.id);
    if (result === null) continue;
    if (result.unsafe) {
      stats.unsafe.push(String(activity.id));
      continue;
    }
    activity.id = result;
    stats.converted += 1;
  }
  return { stats, changed: stats.converted > 0 };
}

function convertCodes(stored) {
  const stats = { total: 0, converted: 0, unsafe: [] };
  if (!stored || !Array.isArray(stored.codes)) return { stats, changed: false };

  for (const code of stored.codes) {
    stats.total += 1;
    const result = convertId(code.activityId);
    if (result === null) continue;
    if (result.unsafe) {
      stats.unsafe.push(String(code.activityId));
      continue;
    }
    code.activityId = result;
    stats.converted += 1;
  }
  return { stats, changed: stats.converted > 0 };
}

// ——— Lock das activities (molde de withActivitiesWriteLock) ———

async function withActivitiesLock(fn) {
  const lockKey = ACTIVITIES_LOCK_KEY(athleteId);
  let acquired = Boolean(
    await redis.set(lockKey, '1', { nx: true, ex: LOCK_TTL_SECONDS }),
  );
  const start = Date.now();
  while (!acquired && Date.now() - start < LOCK_WAIT_MS) {
    await sleep(LOCK_POLL_MS);
    acquired = Boolean(
      await redis.set(lockKey, '1', { nx: true, ex: LOCK_TTL_SECONDS }),
    );
  }
  if (!acquired) {
    throw new Error('Lock de activities ocupado além do teto — abortando');
  }
  try {
    return await fn();
  } finally {
    await redis.del(lockKey);
  }
}

// ——— Descoberta ———

async function discoverAthleteIds() {
  const [activityKeys, codesKeys] = await Promise.all([
    redis.keys('strava:activities:*'),
    redis.keys('strava:unrecognized-codes:*'),
  ]);
  const ids = [
    ...new Set(
      [...activityKeys, ...codesKeys]
        .map((k) => String(k).split(':')[2])
        .filter((p) => /^\d+$/.test(p)),
    ),
  ].sort();
  if (ids.length === 0) {
    throw new Error('Nenhuma chave strava:activities:*/unrecognized-codes:*');
  }
  return ids;
}

// ——— Main ———

async function processAthlete(id, willApply) {
  athleteId = id;
  const report = {
    athleteId: id,
    activities: null,
    codes: null,
    unsafe: [],
  };

  // activities — leitura inicial (dry-run) / leitura fresca sob lock (apply)
  const activitiesKey = ACTIVITIES_KEY(id);
  const initialActivities = await readJson(activitiesKey);
  if (initialActivities === null) {
    report.activities = 'sem chave';
  } else {
    const dry = convertActivities(structuredClone(initialActivities));
    report.activities = dry.stats;
    report.unsafe.push(...dry.stats.unsafe.map((u) => `activities:${u}`));

    if (willApply && dry.changed) {
      await withActivitiesLock(async () => {
        // Re lê sob o lock: só converte o estado fresco (escrita do webhook
        // no meio-tempo não se perde) e preserva o resto do wrapper.
        const fresh = await readJson(activitiesKey);
        if (!fresh) return;
        const live = convertActivities(fresh);
        if (!live.changed) return;
        backup(activitiesKey, fresh);
        await redis.set(activitiesKey, fresh);
        report.activities.applied = live.stats.converted;
      });
    }
  }

  // unrecognized-codes — sem lock próprio (best-effort, auto-regenerável)
  const codesKey = CODES_KEY(id);
  const initialCodes = await readJson(codesKey);
  if (initialCodes !== null) {
    const dry = convertCodes(structuredClone(initialCodes));
    report.codes = dry.stats;
    report.unsafe.push(...dry.stats.unsafe.map((u) => `codes:${u}`));

    if (willApply && dry.changed) {
      const fresh = await readJson(codesKey);
      if (fresh) {
        const live = convertCodes(fresh);
        if (live.changed) {
          backup(codesKey, fresh);
          await redis.set(codesKey, fresh);
          report.codes.applied = live.stats.converted;
        }
      }
    }
  }

  return report;
}

function printStats(label, stats) {
  if (stats === 'sem chave') {
    console.log(`  ${label}: sem chave`);
    return;
  }
  if (stats === null) return;
  const applied =
    stats.applied !== undefined ? `, aplicado=${stats.applied}` : '';
  console.log(
    `  ${label}: total=${stats.total}, number→string=${stats.converted}${applied}, inseguros=${stats.unsafe.length}`,
  );
}

async function main() {
  const ids = athleteId ? [athleteId] : await discoverAthleteIds();
  console.log(`Atletas: ${ids.join(', ')}  |  modo: ${apply ? 'APPLY' : 'dry-run'}`);

  let anyUnsafe = false;
  for (const id of ids) {
    const report = await processAthlete(id, apply);
    console.log(`\n— athlete ${report.athleteId} —`);
    printStats('activities', report.activities);
    printStats('codes', report.codes);
    if (report.unsafe.length > 0) {
      anyUnsafe = true;
      console.log(`  ⚠ INSEGUROS (>2^53, revisão manual): ${report.unsafe.join(', ')}`);
    }
  }

  if (anyUnsafe) {
    console.log('\nFALHOU: ids inseguros encontrados — nada além do reportado foi gravado para eles.');
    process.exit(1);
  }

  if (!apply) {
    console.log('\nDry-run: nada gravado. Rode com --apply para converter.');
  } else {
    console.log(`\nBackfill aplicado (backups em ${BACKUP_DIR}).`);
  }
}

main().catch((error) => {
  console.error(`\nFALHOU: ${error.message}`);
  process.exit(1);
});
