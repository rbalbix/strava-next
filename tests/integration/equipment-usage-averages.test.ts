import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockRequest, createMockResponse } from '../helpers/next-api';
import { SESSION_COOKIE } from '../../src/server/cookies';

const mocks = vi.hoisted(() => ({
  redisGet: vi.fn(),
  fresh: vi.fn(),
  rebuild: vi.fn(),
  convert: vi.fn(),
  getTokens: vi.fn(),
  getAthlete: vi.fn(),
  createStravaClient: vi.fn(),
  logError: vi.fn(),
}));

vi.mock('../../src/services/redis', () => ({
  default: { get: (...args: unknown[]) => mocks.redisGet(...args) },
}));
vi.mock('../../src/services/equipment-usage-averages', () => ({
  getFreshEquipmentUsageAverages: mocks.fresh,
  rebuildEquipmentUsageAverages: mocks.rebuild,
  toEquipmentUsageAveragesResponse: mocks.convert,
}));
vi.mock('../../src/services/strava-auth', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../src/services/strava-auth')>();
  return { ...actual, getAthleteAccessToken: mocks.getTokens };
});
vi.mock('../../src/services/athlete', () => ({ getAthlete: mocks.getAthlete }));
vi.mock('../../src/server/strava-client', () => ({
  createStravaClient: mocks.createStravaClient,
}));
vi.mock('../../src/services/logger', () => ({
  getLogger: () => ({ error: mocks.logError, warn: vi.fn() }),
}));

describe('API /api/app/equipment-usage-averages', () => {
  let handler: typeof import('../../src/pages/api/app/equipment-usage-averages').default;

  beforeEach(async () => {
    ({ default: handler } = await import(
      '../../src/pages/api/app/equipment-usage-averages'
    ));
    vi.resetAllMocks();
    mocks.redisGet.mockResolvedValue('9007199254740993');
    mocks.convert.mockImplementation((value) => ({ bikes: value.bikes }));
  });

  it('returns 401 without a session', async () => {
    mocks.redisGet.mockResolvedValueOnce(null);
    const res = createMockResponse();

    await handler(createMockRequest({ method: 'GET' }), res);

    expect(res.statusCode).toBe(401);
  });

  it('rejects methods other than GET for an authenticated athlete', async () => {
    const res = createMockResponse();

    await handler(
      createMockRequest({
        method: 'POST',
        cookies: { [SESSION_COOKIE]: 'session-token' },
      }),
      res,
    );

    expect(res.statusCode).toBe(405);
    expect(res.headers.Allow).toEqual(['GET']);
    expect(mocks.redisGet).toHaveBeenCalledTimes(1);
  });

  it('serves a current cache using the exact session ID and minimal public fields', async () => {
    const history = { lastUpdated: 1234, activities: [{ private_note: 'secret' }] };
    const cached = {
      lastUpdated: 1234,
      bikes: [{ gearId: 'bike-1', gearName: 'Bike', equipments: [] }],
    };
    mocks.redisGet
      .mockResolvedValueOnce('9007199254740993')
      .mockResolvedValueOnce(history);
    mocks.fresh.mockResolvedValueOnce(cached);
    mocks.convert.mockReturnValueOnce({ bikes: [{ gearId: 'bike-1' }] });
    const res = createMockResponse();

    await handler(
      createMockRequest({
        method: 'GET',
        cookies: { [SESSION_COOKIE]: 'session-token' },
        query: { athleteId: '456' },
      }),
      res,
    );

    expect(mocks.redisGet).toHaveBeenNthCalledWith(
      2,
      'strava:activities:9007199254740993',
    );
    expect(mocks.fresh).toHaveBeenCalledWith('9007199254740993', 1234);
    expect(mocks.getTokens).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ bikes: [{ gearId: 'bike-1' }] });
    expect(JSON.stringify(res.body)).not.toContain('private_note');
  });

  it('rebuilds a missing or stale cache before responding', async () => {
    const history = { lastUpdated: 2345, activities: [] };
    const athlete = { bikes: [{ id: 'bike-1', name: 'Bike One' }] };
    const rebuilt = { lastUpdated: 2345, bikes: [] };
    mocks.redisGet
      .mockResolvedValueOnce('9007199254740993')
      .mockResolvedValueOnce(history);
    mocks.fresh.mockResolvedValueOnce(null);
    mocks.getTokens.mockResolvedValueOnce({ refreshToken: 'refresh' });
    mocks.createStravaClient.mockReturnValueOnce({});
    mocks.getAthlete.mockResolvedValueOnce(athlete);
    mocks.rebuild.mockResolvedValueOnce(rebuilt);
    mocks.convert.mockReturnValueOnce({ bikes: [] });
    const res = createMockResponse();

    await handler(
      createMockRequest({
        method: 'GET',
        cookies: { [SESSION_COOKIE]: 'session-token' },
      }),
      res,
    );

    expect(mocks.getAthlete).toHaveBeenCalledWith({}, '9007199254740993');
    expect(mocks.rebuild).toHaveBeenCalledWith('9007199254740993', [
      { id: 'bike-1', name: 'Bike One' },
    ]);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ bikes: [] });
  });

  it('returns an empty result when no activity history exists', async () => {
    mocks.redisGet
      .mockResolvedValueOnce('9007199254740993')
      .mockResolvedValueOnce(null);
    const res = createMockResponse();

    await handler(
      createMockRequest({
        method: 'GET',
        cookies: { [SESSION_COOKIE]: 'session-token' },
      }),
      res,
    );

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ bikes: [] });
  });

  it('returns a generic 500 for malformed stored activity history', async () => {
    mocks.redisGet
      .mockResolvedValueOnce('9007199254740993')
      .mockResolvedValueOnce({ lastUpdated: 'invalid', activities: [] });
    const res = createMockResponse();

    await handler(
      createMockRequest({
        method: 'GET',
        cookies: { [SESSION_COOKIE]: 'session-token' },
      }),
      res,
    );

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'Internal server error' });
  });

  it('returns 401 when tokens are unavailable during reconstruction', async () => {
    mocks.redisGet
      .mockResolvedValueOnce('9007199254740993')
      .mockResolvedValueOnce({ lastUpdated: 3456, activities: [] });
    mocks.fresh.mockResolvedValueOnce(null);
    mocks.getTokens.mockResolvedValueOnce(null);
    const res = createMockResponse();

    await handler(
      createMockRequest({
        method: 'GET',
        cookies: { [SESSION_COOKIE]: 'session-token' },
      }),
      res,
    );

    expect(res.statusCode).toBe(401);
  });

  it('returns 500 when the server cannot create a Strava client', async () => {
    mocks.redisGet
      .mockResolvedValueOnce('9007199254740993')
      .mockResolvedValueOnce({ lastUpdated: 4567, activities: [] });
    mocks.fresh.mockResolvedValueOnce(null);
    mocks.getTokens.mockResolvedValueOnce({ refreshToken: 'refresh' });
    mocks.createStravaClient.mockReturnValueOnce(null);
    const res = createMockResponse();

    await handler(
      createMockRequest({
        method: 'GET',
        cookies: { [SESSION_COOKIE]: 'session-token' },
      }),
      res,
    );

    expect(res.statusCode).toBe(500);
  });

  it('returns a generic 500 when Redis or rebuilding fails', async () => {
    mocks.redisGet
      .mockResolvedValueOnce('9007199254740993')
      .mockRejectedValueOnce(new Error('private Redis details'));
    const res = createMockResponse();

    await handler(
      createMockRequest({
        method: 'GET',
        cookies: { [SESSION_COOKIE]: 'session-token' },
      }),
      res,
    );

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'Internal server error' });
    expect(JSON.stringify(res.body)).not.toContain('private Redis details');
  });
});
