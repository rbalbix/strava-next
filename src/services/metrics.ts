import redis from './redis';

interface Counter {
  inc: (labels?: Record<string, string> | number) => void;
  getName: () => string;
  getValue: (labels?: Record<string, string>) => number;
  getAll: () => Array<{ labels: Record<string, string>; value: number }>;
}

interface Registry {
  metrics: () => Promise<string>;
  contentType: string;
}

interface MetricDefinition {
  help: string;
  labelNames: string[];
}

// In-memory metrics store
const metricsStore: Map<
  string,
  Array<{ labels: Record<string, string>; value: number }>
> = new Map();
const metricDefinitions: Map<string, MetricDefinition> = new Map();

function stableLabels(labels: Record<string, string>): Record<string, string> {
  return Object.keys(labels)
    .sort()
    .reduce(
      (acc, key) => {
        acc[key] = labels[key];
        return acc;
      },
      {} as Record<string, string>,
    );
}

function labelsToKey(labels: Record<string, string>): string {
  return JSON.stringify(stableLabels(labels));
}

function keyToLabels(key: string): Record<string, string> {
  try {
    return JSON.parse(key);
  } catch (_) {
    return {};
  }
}

async function persistIncrement(
  metricName: string,
  labels: Record<string, string>,
): Promise<void> {
  try {
    const field = labelsToKey(labels);
    await redis.hincrby(`metrics:counter:${metricName}`, field, 1);
  } catch (_) {
    // best-effort persistence
  }
}

async function getPersistentMetric(
  metricName: string,
): Promise<Array<{ labels: Record<string, string>; value: number }> | null> {
  try {
    const raw = await redis.hgetall<Record<string, number | string>>(
      `metrics:counter:${metricName}`,
    );
    if (!raw) return null;

    return Object.entries(raw).map(([labelsKey, value]) => ({
      labels: keyToLabels(labelsKey),
      value: typeof value === 'number' ? value : Number(value || 0),
    }));
  } catch (_) {
    return null;
  }
}

/**
 * Create a counter that tracks increments with optional labels.
 */
function createCounter(
  name: string,
  help: string,
  labelNames: string[] = [],
): Counter {
  if (!metricsStore.has(name)) {
    metricsStore.set(name, []);
  }
  metricDefinitions.set(name, { help, labelNames });

  return {
    inc: (labels?: Record<string, string> | number) => {
      if (typeof window !== 'undefined') return; // no-op on client

      const labelObj =
        typeof labels === 'object' && labels !== null ? labels : {};
      const normalizedLabels = stableLabels(labelObj);

      const store = metricsStore.get(name) || [];
      const existing = store.find(
        (entry) =>
          JSON.stringify(entry.labels) === JSON.stringify(normalizedLabels),
      );

      if (existing) {
        existing.value++;
      } else {
        store.push({ labels: normalizedLabels, value: 1 });
      }

      metricsStore.set(name, store);
      void persistIncrement(name, normalizedLabels);
    },

    getName: () => name,

    getValue: (labels?: Record<string, string>) => {
      const store = metricsStore.get(name) || [];
      const labelObj = labels || {};
      const entry = store.find(
        (e) => JSON.stringify(e.labels) === JSON.stringify(labelObj),
      );
      return entry?.value || 0;
    },

    getAll: () => metricsStore.get(name) || [],
  };
}

/**
 * Create a Prometheus-compatible registry that exports metrics.
 */
function createRegistry(): Registry {
  return {
    metrics: async () => {
      if (typeof window !== 'undefined') return ''; // no-op on client

      let output = '';
      const metricNames = Array.from(metricDefinitions.keys());
      // Leituras Redis independentes: disparadas todas antes de aguardar —
      // antes eram N round-trips sequenciais só para montar o texto.
      const persistedEntries = await Promise.all(
        metricNames.map((metricName) => getPersistentMetric(metricName)),
      );
      for (const [index, metricName] of metricNames.entries()) {
        const definition = metricDefinitions.get(metricName);
        const entries = persistedEntries[index] ?? metricsStore.get(metricName) ?? [];
        output += `# HELP ${metricName} ${definition?.help || 'Custom metric'}\n`;
        output += `# TYPE ${metricName} counter\n`;

        entries.forEach(({ labels, value }) => {
          let labelString = '';
          if (Object.keys(labels).length > 0) {
            const labelPairs = Object.entries(labels)
              .map(([k, v]) => `${k}="${v}"`)
              .join(',');
            labelString = `{${labelPairs}}`;
          }
          output += `${metricName}${labelString} ${value}\n`;
        });
      }

      return output;
    },
    contentType: 'text/plain; version=0.0.4; charset=utf-8',
  };
}

// Create registry and counters
const register = createRegistry();

export const webhookEvents = createCounter(
  'webhook_events_total',
  'Total number of webhook events received',
  ['object_type', 'aspect_type'],
);

export const webhookValidationFailed = createCounter(
  'webhook_validation_failed_total',
  'Total number of webhook payload validation failures',
);

/**
 * Fase 0 do plano 64-bit (docs/superpowers/plans/2026-11-30-strava-64bit-ids-plan.md):
 * id Strava observado sem a forma exata — `reason=webhook_missing_id_str`
 * (payload sem `object_id_str`, processando pelo número possivelmente
 * arredondado) ou `reason=webhook_number_rounded` (o number do payload não
 * bate com o `_str` exato). Zerado = todos os ids chegando com exatidão.
 */
export const stravaIdUnsafe = createCounter(
  'strava_id_unsafe_total',
  'Strava ids processed without an exact string form (missing *_str or rounded number)',
  ['reason'],
);

export const emailSent = createCounter(
  'email_sent_total',
  'Total number of emails sent',
);

export const emailFailed = createCounter(
  'email_failed_total',
  'Total number of failed email sends',
);

export const tokenRefreshAttempts = createCounter(
  'token_refresh_attempts_total',
  'Total number of strava token refresh attempts',
);

export const tokenRefreshSuccess = createCounter(
  'token_refresh_success_total',
  'Total number of successful token refreshes',
);

export const tokenRefreshFailure = createCounter(
  'token_refresh_failure_total',
  'Total number of failed token refreshes',
);

export const activityProcessed = createCounter(
  'activity_processed_total',
  'Total number of activities successfully processed',
);

export const activityFailed = createCounter(
  'activity_failed_total',
  'Total number of activity processing failures',
);

/**
 * Respostas da API do Strava observadas via `on_rate_limit_update`
 * (atribuição do quota — design 2026-11-18): 1 relatório ≈ 1 resposta ≈
 * 1 unidade de quota. Label `context` = fluxo dono da chamada
 * (dashboard / webhook.activity / webhook.athlete / unknown).
 */
export const stravaApiResponses = createCounter(
  'strava_api_responses_total',
  'Strava API responses observed via rate limit headers, by calling context',
  ['context'],
);

export { register };

export default register;
