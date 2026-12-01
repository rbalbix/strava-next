import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockRequest, createMockResponse } from '../helpers/next-api';
import { SESSION_COOKIE } from '../../src/server/cookies';
import { StravaSessionNotFoundError } from '../../src/services/strava-auth';

const mocks = vi.hoisted(() => {
  // O módulo real de strava-auth importa o cliente Redis; só o
  // `getAthleteAccessToken` é substituído aqui. A guarda
  // `isStravaSessionNotFoundError` precisa ser a verdadeira, senão o teste
  // estaria validando uma reimplementação dele própria.
  process.env.UPSTASH_REDIS_REST_URL = 'https://example.upstash.io';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';

  return {
    mockGetAthleteAccessToken: vi.fn(),
    mockGetAthlete: vi.fn(),
    mockGetAthleteStats: vi.fn(),
    mockVerifyIfHasAnyActivities: vi.fn(),
    mockVerifyIfHasAnyGears: vi.fn(),
    mockUpdateStatistics: vi.fn(),
    mockGetEquipmentThresholds: vi.fn(),
    mockGetUnrecognizedCodes: vi.fn(),
    mockLoggerError: vi.fn(),
    mockLoggerWarn: vi.fn(),
    mockRedisGet: vi.fn(),
  };
});

vi.mock('strava', () => ({
  Strava: vi.fn().mockImplementation(() => ({})),
}));

vi.mock('../../src/services/strava-auth', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../src/services/strava-auth')>();
  return {
    ...actual,
    getAthleteAccessToken: mocks.mockGetAthleteAccessToken,
  };
});

vi.mock('../../src/services/athlete', () => ({
  getAthlete: mocks.mockGetAthlete,
  getAthleteStats: mocks.mockGetAthleteStats,
}));

vi.mock('../../src/services/activity', () => ({
  verifyIfHasAnyActivities: mocks.mockVerifyIfHasAnyActivities,
}));

vi.mock('../../src/services/gear', () => ({
  verifyIfHasAnyGears: mocks.mockVerifyIfHasAnyGears,
}));

vi.mock('../../src/services/statistics', () => ({
  updateStatistics: mocks.mockUpdateStatistics,
}));

vi.mock('../../src/services/thresholds', () => ({
  getEquipmentThresholds: mocks.mockGetEquipmentThresholds,
}));

// D14: leitura best-effort do relatório de códigos não reconhecidos —
// mockada no nível do serviço (molde dos thresholds), sem tocar no redis.
vi.mock('../../src/services/unrecognized-codes', () => ({
  getUnrecognizedCodes: mocks.mockGetUnrecognizedCodes,
}));

vi.mock('../../src/services/logger', () => ({
  getLogger: () => ({
    error: mocks.mockLoggerError,
    warn: mocks.mockLoggerWarn,
  }),
}));

// A sessão nova resolve o athleteId no Redis via `gl_session`; sem este mock
// o `resolveStravaSession` bateria no Upstash real (VULN-002 removeu o
// fallback de cookie legado, então todo teste autenticado passa por aqui).
vi.mock('../../src/services/redis', () => ({
  default: {
    get: (...args: unknown[]) => mocks.mockRedisGet(...args),
    setex: vi.fn(),
    del: vi.fn(),
  },
}));

describe('GET /api/dashboard integration', () => {
  let dashboardHandler: typeof import('../../src/pages/api/dashboard').default;
  let appDashboardHandler: typeof import('../../src/pages/api/app/dashboard').default;

  beforeEach(async () => {
    ({ default: dashboardHandler } =
      await import('../../src/pages/api/dashboard'));
    ({ default: appDashboardHandler } =
      await import('../../src/pages/api/app/dashboard'));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CLIENT_ID = 'client-id';
    process.env.CLIENT_SECRET = 'client-secret';
    mocks.mockGetUnrecognizedCodes.mockResolvedValue(null);
    // Todo teste autenticado usa `gl_session`; o registro no Redis devolve o
    // athleteId 123 (mesmo valor do cookie legado anterior). Testes com
    // `mockResolvedValueOnce(777)` têm precedência sobre esta base.
    mocks.mockRedisGet.mockResolvedValue('123');
  });
it('returns 401 for non-GET requests when unauthenticated', async () => {
  const req = createMockRequest({
    method: 'POST', // Changed from GET to POST for the 405 test case, but now expects 401
  });
  const res = createMockResponse();

  await dashboardHandler(req, res);
  expect(res.statusCode).toBe(401);
  expect(res.body).toEqual({ error: 'Unauthorized', reason: 'Session expired or invalid' });
});

it('returns 401 when athlete cookie is missing', async () => {
  const req = createMockRequest({
    method: 'GET',
  });
  const res = createMockResponse();

  await dashboardHandler(req, res);
  expect(res.statusCode).toBe(401);
  expect(res.body).toEqual({ error: 'Unauthorized', reason: 'Session expired or invalid' });
});
  it('returns 401 when tokens are missing', async () => {
    mocks.mockGetAthleteAccessToken.mockResolvedValueOnce(null);
    const req = createMockRequest({
      method: 'GET',
      cookies: { [SESSION_COOKIE]: 'token-opaco' },
    });
    const res = createMockResponse();

    await dashboardHandler(req, res);

    expect(mocks.mockGetAthleteAccessToken).toHaveBeenCalledWith('123');
    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ error: 'Missing auth tokens' });
  });

  it('returns 401 when the session no longer exists in Redis', async () => {
    // Reprodução do caso real: o cookie ainda diz que há sessão, mas o
    // registro do atleta sumiu do Redis (expirado, apagado ou acesso
    // revogado). Isto NÃO é falha do servidor: é falta de autenticação, e o
    // cliente só sabe encerrar a sessão em 401. Antes virava 500 e o usuário
    // ficava preso num painel de erro com retries que nunca resolviam.
    mocks.mockGetAthleteAccessToken.mockRejectedValueOnce(
      new StravaSessionNotFoundError('123'),
    );

    const req = createMockRequest({
      method: 'GET',
      cookies: { [SESSION_COOKIE]: 'token-opaco' },
    });
    const res = createMockResponse();

    await dashboardHandler(req, res);

    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({
      error: 'Unauthorized',
      reason: 'Session expired or invalid',
    });
    // Condição esperada, não erro de servidor: não deve logar ERROR.
    expect(mocks.mockLoggerError).not.toHaveBeenCalled();
  });

  it('returns 200 with dashboard payload when athlete has gear and activities', async () => {
    const athlete = {
      id: 123,
      firstname: 'Athlete',
      lastname: 'Name',
      profile: 'https://example.com/avatar.jpg',
      city: 'São Paulo',
    };
    const athleteStats = { all_ride_totals: { count: 10 } };
    const gearStats = [{ id: 'bike-1', count: 1 }];

    mocks.mockGetAthleteAccessToken.mockResolvedValueOnce({
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: 9999999999,
    });
    mocks.mockGetAthlete.mockResolvedValueOnce(athlete);
    mocks.mockGetAthleteStats.mockResolvedValueOnce(athleteStats);
    mocks.mockVerifyIfHasAnyGears.mockReturnValueOnce(true);
    mocks.mockVerifyIfHasAnyActivities.mockResolvedValueOnce(true);
    mocks.mockUpdateStatistics.mockResolvedValueOnce(gearStats);
    mocks.mockGetEquipmentThresholds.mockResolvedValueOnce({});

    const req = createMockRequest({
      method: 'GET',
      cookies: { [SESSION_COOKIE]: 'token-opaco' },
    });
    const res = createMockResponse();

    await dashboardHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      // Fase 5: id canônico da sessão (string) — não o number do REST.
      athlete: { ...athlete, id: '123' },
      athleteStats,
      hasGear: true,
      hasActivities: true,
      gearStats,
      equipmentThresholds: {},
    });
    expect(mocks.mockUpdateStatistics).toHaveBeenCalledTimes(1);
  });

  // --- D14: relatório de códigos não reconhecidos ---

  const unrecognizedCode = {
    activityId: 42,
    gearName: 'Bike A',
    startDate: '2026-11-05T10:00:00Z',
    word: 'chian',
    suggestion: 'chain',
  };

  function mockFullDashboard(overrides: { hasGear?: boolean } = {}) {
    mocks.mockGetAthleteAccessToken.mockResolvedValueOnce({
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: 9999999999,
    });
    mocks.mockGetAthlete.mockResolvedValueOnce({
      id: 123,
      firstname: 'Athlete',
      lastname: 'Name',
      profile: 'https://example.com/avatar.jpg',
      city: 'São Paulo',
    });
    mocks.mockGetAthleteStats.mockResolvedValueOnce({
      all_ride_totals: { count: 10 },
    });
    mocks.mockVerifyIfHasAnyGears.mockReturnValueOnce(
      overrides.hasGear ?? true,
    );
    mocks.mockVerifyIfHasAnyActivities.mockResolvedValueOnce(true);
    mocks.mockUpdateStatistics.mockResolvedValueOnce([
      { id: 'bike-1', count: 1 },
    ]);
    mocks.mockGetEquipmentThresholds.mockResolvedValueOnce({});
  }

  it('serves the canonical session id as string, never the rounded REST number (Fase 5)', async () => {
    // Plano 64-bit, Fase 5: o id do payload vem da SESSÃO — string exata
    // desde a F2/F3. O `athlete.id` do REST é number e, acima de 2^53,
    // chega arredondado do JSON.parse; o client nunca deve receber o
    // number (round-trip do sessionStorage preserva a string).
    mocks.mockRedisGet.mockResolvedValue('9007199254740993');
    mocks.mockGetAthleteAccessToken.mockResolvedValueOnce({
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: 9999999999,
    });
    mocks.mockGetAthlete.mockResolvedValueOnce({
      id: 9007199254740992, // arredondado — o number que NÃO pode sair
      firstname: 'Athlete',
      lastname: 'Name',
      profile: 'https://example.com/avatar.jpg',
      city: 'São Paulo',
    });
    mocks.mockGetAthleteStats.mockResolvedValueOnce({
      all_ride_totals: { count: 10 },
    });
    mocks.mockVerifyIfHasAnyGears.mockReturnValueOnce(true);
    mocks.mockVerifyIfHasAnyActivities.mockResolvedValueOnce(true);
    mocks.mockUpdateStatistics.mockResolvedValueOnce([
      { id: 'bike-1', count: 1 },
    ]);
    mocks.mockGetEquipmentThresholds.mockResolvedValueOnce({});

    const req = createMockRequest({
      method: 'GET',
      cookies: { [SESSION_COOKIE]: 'token-opaco' },
    });
    const res = createMockResponse();

    await dashboardHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect((res.body as any).athlete.id).toBe('9007199254740993');
  });

  it('returns unrecognizedCodes when the report has cases', async () => {
    mockFullDashboard();
    mocks.mockGetUnrecognizedCodes.mockResolvedValueOnce([unrecognizedCode]);

    const req = createMockRequest({
      method: 'GET',
      cookies: { [SESSION_COOKIE]: 'token-opaco' },
    });
    const res = createMockResponse();

    await dashboardHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(mocks.mockGetUnrecognizedCodes).toHaveBeenCalledWith('123');
    expect((res.body as any).unrecognizedCodes).toEqual([unrecognizedCode]);
  });

  it('omits unrecognizedCodes when the report read fails (best-effort)', async () => {
    mockFullDashboard();
    mocks.mockGetUnrecognizedCodes.mockRejectedValueOnce(
      new Error('redis down'),
    );

    const req = createMockRequest({
      method: 'GET',
      cookies: { [SESSION_COOKIE]: 'token-opaco' },
    });
    const res = createMockResponse();

    await dashboardHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect((res.body as any).unrecognizedCodes).toBeUndefined();
    expect(mocks.mockLoggerError).toHaveBeenCalledWith(
      { err: expect.any(Error) },
      'Failed to load unrecognized codes report',
    );
  });

  it('does not read the report when the athlete has no gear', async () => {
    mockFullDashboard({ hasGear: false });

    const req = createMockRequest({
      method: 'GET',
      cookies: { [SESSION_COOKIE]: 'token-opaco' },
    });
    const res = createMockResponse();

    await dashboardHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(mocks.mockGetUnrecognizedCodes).not.toHaveBeenCalled();
    expect((res.body as any).unrecognizedCodes).toBeUndefined();
  });

  it('returns 200 with app/dashboard payload when thresholds exist', async () => {
    const athlete = {
      id: 123,
      firstname: 'Athlete',
      lastname: 'Name',
      profile: 'https://example.com/avatar.jpg',
      city: 'São Paulo',
    };
    const athleteStats = { all_ride_totals: { count: 10 } };
    const gearStats = [{ id: 'bike-1', count: 1 }];

    mocks.mockGetAthleteAccessToken.mockResolvedValueOnce({
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: 9999999999,
    });
    mocks.mockGetAthlete.mockResolvedValueOnce(athlete);
    mocks.mockGetAthleteStats.mockResolvedValueOnce(athleteStats);
    mocks.mockVerifyIfHasAnyGears.mockReturnValueOnce(true);
    mocks.mockVerifyIfHasAnyActivities.mockResolvedValueOnce(true);
    mocks.mockUpdateStatistics.mockResolvedValueOnce(gearStats);
    mocks.mockGetEquipmentThresholds.mockResolvedValueOnce({
      bike1: { chain: { value: 250, unit: 'km' } },
    });

    const req = createMockRequest({
      method: 'GET',
      cookies: { [SESSION_COOKIE]: 'token-opaco' },
    });
    const res = createMockResponse();

    await appDashboardHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      // Fase 5: id canônico da sessão (string) — não o number do REST.
      athlete: { ...athlete, id: '123' },
      athleteStats,
      hasGear: true,
      hasActivities: true,
      gearStats,
      equipmentThresholds: { bike1: { chain: { value: 250, unit: 'km' } } },
    });
  });

  it('returns empty gearStats when athlete has no gear or activities', async () => {
    const athlete = {
      id: 123,
      firstname: 'Athlete',
      lastname: 'Name',
      profile: 'https://example.com/avatar.jpg',
      city: 'São Paulo',
    };
    const athleteStats = { all_ride_totals: { count: 0 } };

    mocks.mockGetAthleteAccessToken.mockResolvedValueOnce({
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: 9999999999,
    });
    mocks.mockGetAthlete.mockResolvedValueOnce(athlete);
    mocks.mockGetAthleteStats.mockResolvedValueOnce(athleteStats);
    mocks.mockVerifyIfHasAnyGears.mockReturnValueOnce(false);
    mocks.mockVerifyIfHasAnyActivities.mockResolvedValueOnce(false);

    mocks.mockGetEquipmentThresholds.mockResolvedValueOnce({});

    const req = createMockRequest({
      method: 'GET',
      cookies: { [SESSION_COOKIE]: 'token-opaco' },
    });
    const res = createMockResponse();

    await dashboardHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      // Fase 5: id canônico da sessão (string) — não o number do REST.
      athlete: { ...athlete, id: '123' },
      athleteStats,
      hasGear: false,
      hasActivities: false,
      gearStats: [],
      equipmentThresholds: {},
    });
    expect(mocks.mockUpdateStatistics).not.toHaveBeenCalled();
  });

  it('returns 500 when CLIENT_ID or CLIENT_SECRET is missing', async () => {
    delete process.env.CLIENT_ID;
    delete process.env.CLIENT_SECRET;
    // Sem mock de token: o guard síncrono de config responde antes de
    // qualquer I/O (a ordem nova é guard → token), então o fetch nem roda.

    const req = createMockRequest({
      method: 'GET',
      cookies: { [SESSION_COOKIE]: 'token-opaco' },
    });
    const res = createMockResponse();

    await dashboardHandler(req, res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'Server auth config missing' });
  });

  it('returns 500 when an unexpected error happens', async () => {
    mocks.mockGetAthleteAccessToken.mockRejectedValueOnce(new Error('boom'));
    const req = createMockRequest({
      method: 'GET',
      cookies: { [SESSION_COOKIE]: 'token-opaco' },
    });
    const res = createMockResponse();

    await dashboardHandler(req, res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'Internal server error' });
    expect(mocks.mockLoggerError).toHaveBeenCalledTimes(1);
  });

  it('returns 200 and skips equipmentThresholds if thresholds fail', async () => {
    const athlete = {
      id: 123,
      firstname: 'Athlete',
      lastname: 'Name',
      profile: 'https://example.com/avatar.jpg',
      city: 'São Paulo',
    };
    const athleteStats = { all_ride_totals: { count: 10 } };
    const gearStats = [{ id: 'bike-1', count: 1 }];

    mocks.mockGetAthleteAccessToken.mockResolvedValueOnce({
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: 9999999999,
    });
    mocks.mockGetAthlete.mockResolvedValueOnce(athlete);
    mocks.mockGetAthleteStats.mockResolvedValueOnce(athleteStats);
    mocks.mockVerifyIfHasAnyGears.mockReturnValueOnce(true);
    mocks.mockVerifyIfHasAnyActivities.mockResolvedValueOnce(true);
    mocks.mockUpdateStatistics.mockResolvedValueOnce(gearStats);
    mocks.mockGetEquipmentThresholds.mockRejectedValueOnce(
      new Error('redis fail'),
    );

    const req = createMockRequest({
      method: 'GET',
      cookies: { [SESSION_COOKIE]: 'token-opaco' },
    });
    const res = createMockResponse();

    await dashboardHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      // Fase 5: id canônico da sessão (string) — não o number do REST.
      athlete: { ...athlete, id: '123' },
      athleteStats,
      hasGear: true,
      hasActivities: true,
      gearStats,
    });
    expect(mocks.mockLoggerError).toHaveBeenCalledTimes(1);
  });

  it('returns 429 with Retry-After when the Strava rate limit window is exhausted', async () => {
    // O quota é do aplicativo (100 leituras/15min, reset às :00/:15/:30/:45).
    // Sem o mapeamento, tudo virava 500 e o front entrava num loop de retry
    // esquentando a mesma janela (ver useAutoSync: 429 não faz retry).
    mocks.mockGetAthleteAccessToken.mockResolvedValue({
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: 9999999999,
    });
    mocks.mockGetAthlete.mockRejectedValue({
      status: 429,
      message: 'Strava API Error 429: Too Many Requests',
    });

    const req = createMockRequest({
      method: 'GET',
      cookies: { [SESSION_COOKIE]: 'token-opaco' },
    });
    const res = createMockResponse();

    await dashboardHandler(req, res);

    expect(res.statusCode).toBe(429);
    expect(res.body).toEqual({
      error: 'Strava rate limit',
      retryAfterSeconds: expect.any(Number),
    });
    const { retryAfterSeconds } = res.body as { retryAfterSeconds: number };
    // Janela de 15 min: nunca 0, nunca além do próximo reset.
    expect(retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(retryAfterSeconds).toBeLessThanOrEqual(900);
    expect(res.headers['Retry-After']).toBe(String(retryAfterSeconds));
    // Janela esgotada ≠ erro interno: warning, não error.
    expect(mocks.mockLoggerWarn).toHaveBeenCalledTimes(1);
    expect(mocks.mockLoggerError).not.toHaveBeenCalled();

    // O alias que o front chama (/api/app/dashboard) responde igual.
    const appRes = createMockResponse();
    await appDashboardHandler(req, appRes);
    expect(appRes.statusCode).toBe(429);
    expect((appRes.body as { error: string }).error).toBe('Strava rate limit');
  });
});
