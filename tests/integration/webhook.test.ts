import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockRequest, createMockResponse } from '../helpers/next-api';

type LoadWebhookOptions = {
  verifyToken?: string;
  webhookSubscriptionId?: string;
  webhookAllowedIps?: string;
  validationResult?: unknown;
  storedActivitiesData?: unknown;
  athleteTokens?: unknown;
  fetchedActivity?: unknown;
  processActivityResult?: unknown;
  getActivitiesResult?: unknown[];
  mergedActivitiesResult?: unknown[];
  athleteData?: unknown;
  gearsData?: unknown[];
  hasAuth?: number;
  rateLimitCurrent?: number;
  replayInsertResult?: unknown;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
  method?: string;
  nodeEnv?: string;
};

async function loadWebhookHandler(options: LoadWebhookOptions = {}) {
  vi.resetModules();

  // `'verifyToken' in options` distingue "não informado" (default) de
  // explicitamente `undefined` — o caso de env ausente que o guard de
  // verificação precisa rejeitar (fail-closed). Atribuir `undefined` ao
  // process.env viraria a string "undefined"; apagar a chave é o único
  // jeito de simular a env ausente.
  if ('verifyToken' in options) {
    if (options.verifyToken === undefined) {
      delete (process.env as Record<string, string | undefined>).VERIFY_TOKEN;
    } else {
      (process.env as Record<string, string | undefined>).VERIFY_TOKEN =
        options.verifyToken;
    }
  } else {
    (process.env as Record<string, string | undefined>).VERIFY_TOKEN =
      'verify-token';
  }
  (process.env as Record<string, string | undefined>).NODE_ENV =
    options.nodeEnv ?? 'test';
  (process.env as Record<string, string | undefined>).WEBHOOK_ALLOWED_IPS =
    options.webhookAllowedIps ?? '';
  if (options.webhookSubscriptionId !== undefined) {
    (process.env as Record<string, string | undefined>).WEBHOOK_SUBSCRIPTION_ID =
      options.webhookSubscriptionId;
  } else {
    delete (process.env as Record<string, string | undefined>)
      .WEBHOOK_SUBSCRIPTION_ID;
  }

  const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };

  const redisMock = {
    exists: vi.fn().mockResolvedValue(options.hasAuth ?? 1),
    // Espera do delete (item 3/4): checa a lock de statistics antes de
    // apagar — null = sem voo em andamento (nenhuma espera nos testes).
    get: vi.fn().mockResolvedValue(null),
    incr: vi.fn().mockResolvedValue(options.rateLimitCurrent ?? 1),
    expire: vi.fn().mockResolvedValue(1),
    set: vi
      .fn()
      .mockResolvedValue(
        options.replayInsertResult === undefined
          ? 'OK'
          : options.replayInsertResult,
      ),
    del: vi.fn().mockResolvedValue(1),
  };

  const validateWebhookEvent = vi
    .fn()
    .mockReturnValue(
      options.validationResult ?? {
        success: true,
        data: {
          aspect_type: 'delete',
          event_time: Math.floor(Date.now() / 1000),
          object_id: 123,
          object_type: 'athlete',
          owner_id: 987,
          subscription_id: 1,
        },
      },
    );

  const webhookEventsInc = vi.fn();
  const webhookValidationFailedInc = vi.fn();
  const stravaIdUnsafeInc = vi.fn();
  const fetchStravaActivity = vi.fn().mockResolvedValue(
    options.fetchedActivity ?? { id: 123, name: 'Ride' },
  );
  const getActivities = vi
    .fn()
    .mockResolvedValue(options.getActivitiesResult ?? []);
  const processActivities = vi.fn().mockResolvedValue(undefined);
  const processActivity = vi
    .fn()
    .mockResolvedValue(
      'processActivityResult' in options ? options.processActivityResult : [],
    );
  const apiRemoteStorageGet = vi.fn().mockResolvedValue({
    data: options.storedActivitiesData ?? null,
  });
  const getAthlete = vi
    .fn()
    .mockResolvedValue(options.athleteData ?? { id: 987, bikes: [] });
  const getGears = vi.fn().mockReturnValue(options.gearsData ?? []);
  const updateStatistics = vi.fn().mockResolvedValue([]);
  const getAthleteAccessToken = vi
    .fn()
    .mockResolvedValue(
      options.athleteTokens ?? {
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        expiresAt: 9999999999,
      },
    );
  const mergeActivities = vi
    .fn()
    .mockReturnValue(options.mergedActivitiesResult ?? []);

  vi.doMock('../../src/services/logger', () => ({
    getLogger: () => mockLogger,
  }));

  vi.doMock('../../src/services/webhook-validation', () => ({
    validateWebhookEvent,
  }));

  vi.doMock('../../src/services/redis', () => ({
    default: redisMock,
  }));

  vi.doMock('../../src/services/metrics', () => ({
    webhookEvents: { inc: webhookEventsInc },
    webhookValidationFailed: { inc: webhookValidationFailedInc },
    stravaIdUnsafe: { inc: stravaIdUnsafeInc },
    // strava-client (real) importa o contador de atribuição do quota.
    stravaApiResponses: { inc: vi.fn() },
  }));

  vi.doMock('../../src/services/activity', () => ({
    fetchStravaActivity,
    getActivities,
    processActivities,
    processActivity,
    // Item 2 (merge-safe): lock de escrita — relê via remoteStorage (neste
    // suíte o get é determinístico, sem cadeias `Once`), roda o merge/filter
    // real e grava pelo mock de processActivities, que é o que os testes
    // assertam.
    withActivitiesWriteLock: async (
      athleteId: number,
      fn: (current: any[]) => any,
    ) => {
      const res = await apiRemoteStorageGet(
        `strava:activities:${athleteId}`,
      );
      const data = res?.data;
      const current =
        data && typeof data === 'object' && Array.isArray(data.activities)
          ? data.activities
          : [];
      const next = await fn(current);
      if (next !== null && next !== undefined) {
        await processActivities(athleteId, next);
      }
      return next;
    },
    // Item 4 (LGPD): guarda antes de toda gravação (default: atleta existe).
    athleteStillExists: async () => true,
  }));

  vi.doMock('../../src/services/api', () => ({
    apiRemoteStorage: { get: apiRemoteStorageGet },
  }));

  vi.doMock('../../src/services/athlete', () => ({
    getAthlete,
  }));

  vi.doMock('../../src/services/gear', () => ({
    getGears,
  }));

  vi.doMock('../../src/services/statistics', () => ({
    updateStatistics,
  }));

  vi.doMock('../../src/services/strava-auth', () => ({
    getAthleteAccessToken,
  }));

  vi.doMock('../../src/services/utils', () => ({
    mergeActivities,
  }));

  vi.doMock('../../src/services/email', () => ({
    sendEmail: vi.fn(),
  }));

  vi.doMock('strava', () => ({
    Strava: vi.fn().mockImplementation(() => ({})),
  }));

  (process.env as Record<string, string | undefined>).CLIENT_ID = 'client-id';
  (process.env as Record<string, string | undefined>).CLIENT_SECRET =
    'client-secret';

  const { default: webhookHandler } = await import('../../src/pages/api/webhook');

  const req = createMockRequest({
    method: options.method ?? 'POST',
    headers: {
      'x-request-id': 'req-id-1',
      'x-forwarded-for': '127.0.0.1',
    },
    query: options.query ?? {},
    body:
      options.body ??
      ({
        any: 'payload',
      } as unknown),
  });
  const res = createMockResponse();

  return {
    webhookHandler,
    req,
    res,
    redisMock,
    validateWebhookEvent,
    webhookEventsInc,
    webhookValidationFailedInc,
    stravaIdUnsafeInc,
    fetchStravaActivity,
    getActivities,
    processActivities,
    processActivity,
    apiRemoteStorageGet,
    getAthlete,
    getGears,
    updateStatistics,
    getAthleteAccessToken,
    mergeActivities,
  };
}

describe('/api/webhook integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 200 for GET webhook validation with matching token', async () => {
    const { webhookHandler, req, res } = await loadWebhookHandler({
      method: 'GET',
      query: {
        'hub.mode': 'subscribe',
        'hub.verify_token': 'verify-token',
        'hub.challenge': 'challenge-value',
      },
    });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ 'hub.challenge': 'challenge-value' });
  });

  it('returns 400 for POST verification attempt', async () => {
    const { webhookHandler, req, res } = await loadWebhookHandler({
      method: 'POST',
      query: { 'hub.verify_token': 'verify-token' },
    });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid method for verification' });
  });

  it('returns 403 for GET webhook validation with invalid token', async () => {
    const { webhookHandler, req, res } = await loadWebhookHandler({
      method: 'GET',
      query: {
        'hub.mode': 'subscribe',
        'hub.verify_token': 'wrong-token',
        'hub.challenge': 'challenge-value',
      },
    });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ error: 'Token inválido' });
  });

  it('returns 500 when VERIFY_TOKEN is not configured (fail-closed)', async () => {
    // Sem a env, a comparação virava `undefined === undefined` e aceitava a
    // verificação sem token — qualquer originador ativava o webhook.
    const { webhookHandler, req, res } = await loadWebhookHandler({
      method: 'GET',
      verifyToken: undefined,
      query: {
        'hub.mode': 'subscribe',
        'hub.challenge': 'challenge-value',
      },
    });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'Webhook verification not configured' });
  });

  it('returns 400 when payload validation fails', async () => {
    const { webhookHandler, req, res, webhookValidationFailedInc } =
      await loadWebhookHandler({
        validationResult: { success: false, error: 'invalid payload' },
      });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({
      error: 'Invalid payload',
      details: 'invalid payload',
    });
    expect(webhookValidationFailedInc).toHaveBeenCalledTimes(1);
  });

  it('returns 403 when athlete has no stored auth for non-delete athlete event', async () => {
    const { webhookHandler, req, res } = await loadWebhookHandler({
      hasAuth: 0,
      validationResult: {
        success: true,
        data: {
          aspect_type: 'create',
          event_time: Math.floor(Date.now() / 1000),
          object_id: 123,
          object_type: 'activity',
          owner_id: 987,
          subscription_id: 1,
        },
      },
    });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ error: 'Athlete not authorized' });
  });

  it('returns 429 when rate limit is exceeded', async () => {
    const { webhookHandler, req, res } = await loadWebhookHandler({
      hasAuth: 1,
      rateLimitCurrent: 70,
    });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(429);
    expect(res.headers['Retry-After']).toBe('60');
    expect(res.body).toEqual({ error: 'Rate limit exceeded' });
  });

  it('returns duplicate marker when replay guard blocks event', async () => {
    const { webhookHandler, req, res } = await loadWebhookHandler({
      hasAuth: 1,
      rateLimitCurrent: 1,
      replayInsertResult: null,
    });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ received: true, duplicate: true });
  });

  it('returns 200 for a valid athlete delete event', async () => {
    const { webhookHandler, req, res, redisMock, webhookEventsInc } =
      await loadWebhookHandler({
        hasAuth: 1,
        rateLimitCurrent: 1,
        replayInsertResult: 'OK',
        validationResult: {
          success: true,
          data: {
            aspect_type: 'delete',
            event_time: Math.floor(Date.now() / 1000),
            object_id: 123,
            object_type: 'athlete',
            owner_id: 987,
            subscription_id: 1,
          },
        },
      });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ received: true });
    expect(webhookEventsInc).toHaveBeenCalledTimes(1);
    expect(redisMock.del).toHaveBeenCalledTimes(1);
    // D14: o relatório de códigos não reconhecidos sai junto no delete
    // do atleta (LGPD). Item 3/4: as duas locks de sync também — segurar
    // lock de dado apagado só atrasaria a próxima gravação legítima.
    expect(redisMock.del).toHaveBeenCalledWith(
      'strava:auth:987',
      'strava:activities:987',
      'strava:statistics:987',
      'strava:equipment-usage-averages:987',
      'strava:lock:refresh:987',
      'strava:unrecognized-codes:987',
      'strava:lock:statistics:987',
      'strava:lock:activities:987',
    );
  });

  it('athlete delete waits for the in-flight statistics flight before wiping (LGPD)', async () => {
    const { webhookHandler, req, res, redisMock } = await loadWebhookHandler({
      hasAuth: 1,
      rateLimitCurrent: 1,
      replayInsertResult: 'OK',
      validationResult: {
        success: true,
        data: {
          aspect_type: 'delete',
          event_time: Math.floor(Date.now() / 1000),
          object_id: 123,
          object_type: 'athlete',
          owner_id: 987,
          subscription_id: 1,
        },
      },
    });
    // O voo em andamento segura a lock na primeira checagem; no poll
    // seguinte (500ms) já liberou.
    redisMock.get.mockResolvedValueOnce('1');

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(redisMock.get).toHaveBeenCalledWith('strava:lock:statistics:987');
    // O apagar acontece DEPOIS da espera — nunca antes.
    expect(redisMock.del).toHaveBeenCalledWith(
      'strava:auth:987',
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      'strava:lock:statistics:987',
      'strava:lock:activities:987',
    );
    const heldAt = redisMock.get.mock.invocationCallOrder[0];
    const wipedAt = redisMock.del.mock.invocationCallOrder[0];
    expect(heldAt).toBeLessThan(wipedAt);
  });

  it('returns 500 in production when subscription guard is missing', async () => {
    const { webhookHandler, req, res } = await loadWebhookHandler({
      nodeEnv: 'production',
      webhookSubscriptionId: undefined,
    });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'Webhook subscription guard not configured' });
  });

  it('returns 403 when subscription_id mismatches configured subscription', async () => {
    const { webhookHandler, req, res } = await loadWebhookHandler({
      webhookSubscriptionId: '777',
      validationResult: {
        success: true,
        data: {
          aspect_type: 'delete',
          event_time: Math.floor(Date.now() / 1000),
          object_id: 123,
          object_type: 'athlete',
          owner_id: 987,
          subscription_id: 999,
        },
      },
    });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ error: 'Invalid subscription' });
  });

  it('rate-limits per IP BEFORE the subscription_id check (VULN-003)', async () => {
    // O brute-force do `subscription_id` acontecia antes de qualquer rate
    // limit (o limite por atleta só roda depois do `hasAuth`). Com o limite
    // por IP aplicado antes da checagem, um IP acima do teto recebe 429 mesmo
    // errando a assinatura — sem ele, responderia 403 e seguia ilimitado.
    const { webhookHandler, req, res } = await loadWebhookHandler({
      rateLimitCurrent: 200, // acima do teto por IP (180/min)
      webhookSubscriptionId: '777',
      validationResult: {
        success: true,
        data: {
          aspect_type: 'delete',
          event_time: Math.floor(Date.now() / 1000),
          object_id: 123,
          object_type: 'athlete',
          owner_id: 987,
          subscription_id: 999, // errada de propósito
        },
      },
    });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(429);
    expect(res.headers['Retry-After']).toBe('60');
    expect(res.body).toEqual({ error: 'Rate limit exceeded' });
  });

  it('returns 200 for athlete delete event without stored auth (idempotent)', async () => {
    const { webhookHandler, req, res } = await loadWebhookHandler({
      hasAuth: 0,
      validationResult: {
        success: true,
        data: {
          aspect_type: 'delete',
          event_time: Math.floor(Date.now() / 1000),
          object_id: 123,
          object_type: 'athlete',
          owner_id: 987,
          subscription_id: 1,
        },
      },
    });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ received: true });
  });

  it('returns 405 for unsupported methods', async () => {
    const { webhookHandler, req, res } = await loadWebhookHandler({
      method: 'PUT',
    });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(405);
    expect(res.ended).toBe(true);
  });

  it('processes activity create on first sync using single activity fetch', async () => {
    const eventTime = Math.floor(Date.now() / 1000);
    const { webhookHandler, req, res, fetchStravaActivity, processActivity, updateStatistics } =
      await loadWebhookHandler({
        validationResult: {
          success: true,
          data: {
            aspect_type: 'create',
            event_time: eventTime,
            object_id: 4321,
            object_type: 'activity',
            owner_id: 987,
            subscription_id: 1,
          },
        },
        storedActivitiesData: null,
      });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ received: true });
    expect(fetchStravaActivity).toHaveBeenCalledWith(
      '4321',
      expect.any(Object),
    );
    expect(processActivity).toHaveBeenCalledWith(expect.any(Object), '987');
    expect(updateStatistics).toHaveBeenCalledWith(expect.any(Object), '987', {
      forceRecompute: true,
    });
  });

  it('processes activity update with stored activities', async () => {
    const eventTime = Math.floor(Date.now() / 1000);
    const { webhookHandler, req, res, fetchStravaActivity, processActivity, processActivities, updateStatistics } =
      await loadWebhookHandler({
        validationResult: {
          success: true,
          data: {
            aspect_type: 'update',
            event_time: eventTime,
            object_id: 200,
            object_type: 'activity',
            owner_id: 987,
            subscription_id: 1,
          },
        },
        storedActivitiesData: {
          lastUpdated: 1700000000,
          activities: [{ id: 100 }],
        },
      });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(fetchStravaActivity).toHaveBeenCalledWith('200', expect.any(Object));
    expect(processActivity).toHaveBeenCalledWith(expect.any(Object), '987');
    expect(processActivities).not.toHaveBeenCalled();
    expect(updateStatistics).toHaveBeenCalledTimes(1);
    expect(updateStatistics).toHaveBeenCalledWith(expect.any(Object), '987', {
      forceRecompute: true,
    });
  });

  it('does not acknowledge an activity update when persistence fails', async () => {
    const eventTime = Math.floor(Date.now() / 1000);
    const replayKey = `strava:webhook:seen:987:activity:200:update:${eventTime}`;
    const { webhookHandler, req, res, redisMock, updateStatistics } =
      await loadWebhookHandler({
        validationResult: {
          success: true,
          data: {
            aspect_type: 'update',
            event_time: eventTime,
            object_id: 200,
            object_type: 'activity',
            owner_id: 987,
            subscription_id: 1,
          },
        },
        storedActivitiesData: {
          lastUpdated: 1700000000,
          activities: [{ id: 200 }],
        },
        fetchedActivity: {
          id: 200,
          name: 'PCN *',
          private_note: 'Lub rearshifter rearderailleur',
        },
        processActivityResult: null,
      });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(500);
    expect(redisMock.del).toHaveBeenCalledWith(replayKey);
    expect(updateStatistics).not.toHaveBeenCalled();
  });

  it('processes activity create with stored activities and merges collections', async () => {
    const eventTime = Math.floor(Date.now() / 1000);
    const activitiesFromApi = [{ id: 200 }];
    const storedActivities = [{ id: 100 }];
    const mergedActivities = [{ id: 200 }, { id: 100 }];

    const {
      webhookHandler,
      req,
      res,
      getAthlete,
      getGears,
      getActivities,
      mergeActivities,
      processActivities,
      updateStatistics,
    } = await loadWebhookHandler({
      validationResult: {
        success: true,
        data: {
          aspect_type: 'create',
          event_time: eventTime,
          object_id: 300,
          object_type: 'activity',
          owner_id: 987,
          subscription_id: 1,
        },
      },
      storedActivitiesData: {
        lastUpdated: 1700000000,
        activities: storedActivities,
      },
      athleteData: { id: 987, bikes: [{ id: 'bike-1' }] },
      gearsData: [{ id: 'bike-1' }],
      getActivitiesResult: activitiesFromApi,
      mergedActivitiesResult: mergedActivities,
    });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(getAthlete).toHaveBeenCalledTimes(1);
    expect(getGears).toHaveBeenCalledTimes(1);
    expect(getActivities).toHaveBeenCalledWith(
      expect.any(Object),
      [{ id: 'bike-1' }],
      null,
      1700000000,
    );
    expect(mergeActivities).toHaveBeenCalledWith(activitiesFromApi, storedActivities);
    expect(processActivities).toHaveBeenCalledWith('987', mergedActivities);
    expect(updateStatistics).toHaveBeenCalledTimes(1);
  });

  it('processes activity delete with stored activities and removes deleted item', async () => {
    const eventTime = Math.floor(Date.now() / 1000);
    const existing = [{ id: 111 }, { id: 222 }, { id: 333 }];
    const { webhookHandler, req, res, processActivities, updateStatistics } =
      await loadWebhookHandler({
        validationResult: {
          success: true,
          data: {
            aspect_type: 'delete',
            event_time: eventTime,
            object_id: 222,
            object_type: 'activity',
            owner_id: 987,
            subscription_id: 1,
          },
        },
        storedActivitiesData: {
          lastUpdated: 1700000000,
          activities: existing,
        },
      });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(processActivities).toHaveBeenCalledWith('987', [{ id: 111 }, { id: 333 }]);
    expect(updateStatistics).toHaveBeenCalledTimes(1);
  });

  it('passes the exact string id to the API when the number is rounded (>2^53)', async () => {
    const eventTime = Math.floor(Date.now() / 1000);
    const { webhookHandler, req, res, fetchStravaActivity, stravaIdUnsafeInc } =
      await loadWebhookHandler({
        validationResult: {
          success: true,
          data: {
            aspect_type: 'update',
            event_time: eventTime,
            // number já arredondado (JSON) × forma exata preservada no _str
            object_id: 9007199254740992,
            object_id_str: '9007199254740993',
            object_type: 'activity',
            owner_id: 987,
            owner_id_str: '987',
            subscription_id: 1,
          },
        },
        storedActivitiesData: {
          lastUpdated: 1700000000,
          activities: [{ id: 200 }],
        },
      });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(200);
    // A URL da API recebe o id EXATO — nunca o number arredondado.
    expect(fetchStravaActivity).toHaveBeenCalledWith(
      '9007199254740993',
      expect.any(Object),
    );
    expect(stravaIdUnsafeInc).toHaveBeenCalledWith({
      reason: 'webhook_number_rounded',
    });
  });

  it('counts events processed without the exact string form', async () => {
    const eventTime = Math.floor(Date.now() / 1000);
    const { webhookHandler, req, res, stravaIdUnsafeInc } =
      await loadWebhookHandler({
        validationResult: {
          success: true,
          data: {
            aspect_type: 'create',
            event_time: eventTime,
            object_id: 4321,
            object_type: 'activity',
            owner_id: 987,
            subscription_id: 1,
          },
        },
        storedActivitiesData: {
          lastUpdated: 1700000000,
          activities: [{ id: 100 }],
        },
      });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(stravaIdUnsafeInc).toHaveBeenCalledWith({
      reason: 'webhook_missing_id_str',
    });
  });

  it('deletes stored activity when event id is string and stored ids are mixed', async () => {
    const eventTime = Math.floor(Date.now() / 1000);
    const { webhookHandler, req, res, processActivities } =
      await loadWebhookHandler({
        validationResult: {
          success: true,
          data: {
            aspect_type: 'delete',
            event_time: eventTime,
            object_id: 9007199254740992,
            object_id_str: '9007199254740993',
            object_type: 'activity',
            owner_id: 987,
            subscription_id: 1,
          },
        },
        storedActivitiesData: {
          lastUpdated: 1700000000,
          // number legado + string nova no mesmo cache (transição D2-A)
          activities: [{ id: 111 }, { id: '9007199254740993' }],
        },
      });

    await webhookHandler(req, res);

    expect(res.statusCode).toBe(200);
    // O `!==` puro não casaria string × number — `sameStravaId` remove.
    expect(processActivities).toHaveBeenCalledWith('987', [{ id: 111 }]);
  });
});
