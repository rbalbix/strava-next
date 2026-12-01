import { beforeEach, describe, expect, it, vi } from 'vitest';

type LoadOptions = {
  remoteGetImpl?: ReturnType<typeof vi.fn>;
  getAthleteImpl?: ReturnType<typeof vi.fn>;
  getGearsImpl?: ReturnType<typeof vi.fn>;
  getActivitiesImpl?: ReturnType<typeof vi.fn>;
  processActivitiesImpl?: ReturnType<typeof vi.fn>;
  saveRemoteImpl?: ReturnType<typeof vi.fn>;
  saveUnrecognizedCodesImpl?: ReturnType<typeof vi.fn>;
  getUnrecognizedCodesImpl?: ReturnType<typeof vi.fn>;
  rebuildEquipmentUsageAveragesImpl?: ReturnType<typeof vi.fn>;
  // D14.1: auto-refresh do relatório
  fetchStravaActivityImpl?: ReturnType<typeof vi.fn>;
  processActivityImpl?: ReturnType<typeof vi.fn>;
  getStoredUnrecognizedCodesImpl?: ReturnType<typeof vi.fn>;
  recordRefreshAttemptImpl?: ReturnType<typeof vi.fn>;
  // Item 2 (merge-safe): lock de escrita e guarda LGPD — os testes de
  // concorrência/deleção injetam o comportamento; default = fiel ao fluxo.
  withActivitiesWriteLockImpl?: (
    athleteId: number,
    fn: (current: any[]) => any,
  ) => Promise<any>;
  athleteStillExistsImpl?: (athleteId: number) => Promise<boolean>;
  // Item 3 (single-flight): retorno do redis.set da lock de statistics —
  // 'OK' = livre, null = ocupada (voo em outra instância).
  statisticsLockSetImpl?: ReturnType<typeof vi.fn>;
};

async function loadStatisticsModule(options: LoadOptions = {}) {
  vi.resetModules();

  const baseRemoteGet =
    options.remoteGetImpl ?? vi.fn().mockResolvedValue({ data: null });
  // Item 2: o helper real relê a base DENTRO do lock. Aqui a releitura usa
  // o último payload de activities lido do remoteStorage — os testes
  // existentes não têm uma leitura extra nas cadeias `Once`, e um read de
  // verdade mudaria a contagem de chamadas.
  let lastActivities: any[] = [];
  const apiRemoteStorageGet = vi.fn(async (key: string) => {
    const res = await baseRemoteGet(key);
    const data = res?.data;
    if (
      data &&
      typeof data === 'object' &&
      Array.isArray((data as { activities?: unknown[] }).activities)
    ) {
      lastActivities = (data as { activities: any[] }).activities;
    }
    return res;
  });
  const getAthlete = options.getAthleteImpl ?? vi.fn().mockResolvedValue({});
  const getGears = options.getGearsImpl ?? vi.fn().mockReturnValue([]);
  const getActivities =
    options.getActivitiesImpl ?? vi.fn().mockResolvedValue([]);
  const processActivities =
    options.processActivitiesImpl ?? vi.fn().mockResolvedValue(undefined);
  const saveRemote =
    options.saveRemoteImpl ?? vi.fn().mockResolvedValue({ success: true });
  // D14: relatório de códigos não reconhecidos — save best-effort / get do
  // backfill (null = chave ausente). O redis real nunca carrega aqui.
  const saveUnrecognizedCodes =
    options.saveUnrecognizedCodesImpl ?? vi.fn().mockResolvedValue(undefined);
  const getUnrecognizedCodes =
    options.getUnrecognizedCodesImpl ?? vi.fn().mockResolvedValue(null);
  const rebuildEquipmentUsageAverages =
    options.rebuildEquipmentUsageAveragesImpl ??
    vi.fn().mockResolvedValue(null);
  // D14.1: auto-refresh do relatório — defaults sem relatório/fetch para os
  // testes existentes seguirem sem tocar nas cadeias `Once` do redis.
  const fetchStravaActivity = options.fetchStravaActivityImpl ?? vi.fn();
  const processActivity =
    options.processActivityImpl ?? vi.fn().mockResolvedValue(null);
  const getStoredUnrecognizedCodes =
    options.getStoredUnrecognizedCodesImpl ?? vi.fn().mockResolvedValue(null);
  const recordRefreshAttempt =
    options.recordRefreshAttemptImpl ?? vi.fn().mockResolvedValue(undefined);
  const logger = {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };

  // Item 3 (single-flight): statistics.ts importa redis para a lock de
  // statistics — mockado aqui para o Upstash real nunca carregar (padrão
  // da suíte: "o redis real nunca carrega aqui"). Default 'OK' = lock
  // adquirida na primeira tentativa: os testes existentes não esperam.
  const redisSet =
    options.statisticsLockSetImpl ?? vi.fn().mockResolvedValue('OK');
  const redisDel = vi.fn().mockResolvedValue(1);
  vi.doMock('../../../src/services/redis', () => ({
    default: {
      set: redisSet,
      del: redisDel,
      get: vi.fn().mockResolvedValue(null),
    },
  }));

  vi.doMock('../../../src/services/api', () => ({
    apiRemoteStorage: { get: apiRemoteStorageGet },
  }));
  vi.doMock('../../../src/services/athlete', () => ({ getAthlete }));
  vi.doMock('../../../src/services/gear', () => ({
    getGears,
    // D15: este teste de fluxo injeta os gears pelo mock do getGears; a
    // lógica real de ordenação é coberta em gear.test.ts.
    orderGearsByLastUse: () => getGears({} as any),
  }));
  vi.doMock('../../../src/services/activity', () => ({
    getActivities,
    processActivities,
    fetchStravaActivity,
    processActivity,
    // Item 2 (merge-safe): lock de escrita — relê (último payload lido,
    // ver acima), roda o merge real de statistics e grava pelo mock de
    // processActivities, que é o que os testes assertam.
    withActivitiesWriteLock:
      options.withActivitiesWriteLockImpl ??
      (async (athleteId: number, fn: (current: any[]) => any) => {
        const next = await fn(lastActivities);
        if (next !== null && next !== undefined) {
          await processActivities(athleteId, next);
        }
        return next;
      }),
    // Item 4 (LGPD): guarda antes de toda gravação — default "existe"
    // mantém os testes existentes gravando; testes de delete injetam false.
    athleteStillExists: options.athleteStillExistsImpl ?? (async () => true),
  }));
  vi.doMock('../../../src/services/utils', () => ({ saveRemote }));
  vi.doMock('../../../src/services/unrecognized-codes', () => ({
    saveUnrecognizedCodes,
    getUnrecognizedCodes,
    getStoredUnrecognizedCodes,
    recordRefreshAttempt,
  }));
  vi.doMock('../../../src/services/equipment-usage-averages', () => ({
    rebuildEquipmentUsageAverages,
  }));
  vi.doMock('../../../src/services/logger', () => ({
    getLogger: () => logger,
  }));

  const mod = await import('../../../src/services/statistics');

  return {
    ...mod,
    apiRemoteStorageGet,
    getAthlete,
    getGears,
    getActivities,
    processActivities,
    saveRemote,
    saveUnrecognizedCodes,
    rebuildEquipmentUsageAverages,
    getUnrecognizedCodes,
    fetchStravaActivity,
    processActivity,
    getStoredUnrecognizedCodes,
    recordRefreshAttempt,
    redisSet,
    redisDel,
    logger,
  };
}

describe('statistics flow service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.RECONCILIATION_INTERVAL_SECONDS;
    delete process.env.RECONCILIATION_LOOKBACK_SECONDS;
  });

  it('uses the reconciliation defaults and validates environment overrides', async () => {
    const { getReconciliationIntervalSeconds, getReconciliationLookbackSeconds } =
      await loadStatisticsModule();

    expect(getReconciliationIntervalSeconds()).toBe(Infinity);
    expect(getReconciliationLookbackSeconds()).toBe(14 * 24 * 60 * 60);

    process.env.RECONCILIATION_INTERVAL_SECONDS = '60';
    process.env.RECONCILIATION_LOOKBACK_SECONDS = '1000';
    expect(getReconciliationIntervalSeconds()).toBe(60);
    expect(getReconciliationLookbackSeconds()).toBe(1000);
  });

  it('reconciles from the last reconciliation time despite fresh activity writes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      process.env.RECONCILIATION_INTERVAL_SECONDS = '60';
      process.env.RECONCILIATION_LOOKBACK_SECONDS = '1000';

      const now = Math.floor(Date.now() / 1000);
      const lastUpdated = now;
      const remoteGetImpl = vi
        .fn()
        .mockResolvedValueOnce({
          data: {
            lastUpdated,
            activities: [{ id: 1, sport_type: 'Ride' }],
          },
        })
        .mockResolvedValueOnce({
          data: {
            lastUpdated,
            lastReconciledAt: now - 120,
            statistics: [{ id: 'bike-1' }],
          },
        });
      const getActivities = vi.fn().mockResolvedValue([]);
      const saveRemote = vi.fn().mockResolvedValue({ success: true });

      const { updateStatistics, getAthlete } = await loadStatisticsModule({
        remoteGetImpl,
        getActivitiesImpl: getActivities,
        saveRemoteImpl: saveRemote,
        getAthleteImpl: vi.fn().mockResolvedValue({ id: 123 }),
        getGearsImpl: vi.fn().mockReturnValue([]),
      });

      await updateStatistics({} as any, '123');

      expect(getAthlete).toHaveBeenCalled();
      expect(getActivities).toHaveBeenCalledWith(
        expect.anything(),
        [],
        null,
        now - 1000,
      );
      expect(JSON.parse(saveRemote.mock.calls[0][1]).lastReconciledAt).toBe(now);
    } finally {
      vi.useRealTimers();
    }
  });

  it('persists a maintenance code returned by a periodic activity reconciliation', async () => {
    process.env.RECONCILIATION_INTERVAL_SECONDS = '60';
    process.env.RECONCILIATION_LOOKBACK_SECONDS = '1000';

    const now = Math.floor(Date.now() / 1000);
    const cachedActivity = {
      id: 42,
      name: 'PCN **',
      distance: 10_000,
      moving_time: 600,
      sport_type: 'Ride',
      start_date_local: '2026-11-26T08:00:00Z',
      gear_id: 'bike-1',
      private_note: '',
      synced_at: now - 120,
    };
    const editedActivity = {
      ...cachedActivity,
      name: 'PCN *',
      private_note: 'Lub rearshifter rearderailleur',
      synced_at: now,
    };
    const remoteGetImpl = vi
      .fn()
      .mockResolvedValueOnce({
        data: { lastUpdated: now, activities: [cachedActivity] },
      })
      .mockResolvedValueOnce({
        data: {
          lastUpdated: now,
          lastReconciledAt: now - 120,
          statistics: [{ id: 'bike-1' }],
        },
      });
    const getActivities = vi.fn().mockResolvedValue([editedActivity]);
    const saveRemote = vi.fn().mockResolvedValue({ success: true });

    const { updateStatistics } = await loadStatisticsModule({
      remoteGetImpl,
      getActivitiesImpl: getActivities,
      saveRemoteImpl: saveRemote,
      getAthleteImpl: vi.fn().mockResolvedValue({
        id: 123,
        bikes: [{ id: 'bike-1', name: 'Bike' }],
        shoes: [],
      }),
      getGearsImpl: vi.fn().mockReturnValue([{ id: 'bike-1', name: 'Bike' }]),
    });

    await updateStatistics({} as any, '123');

    const statisticsWrite = saveRemote.mock.calls.find(
      ([key]) => key === 'strava:statistics:123',
    );
    expect(statisticsWrite).toBeDefined();
    expect(JSON.parse(statisticsWrite![1]).statistics[0].equipments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'rearshifter' }),
        expect.objectContaining({ id: 'rearderailleur' }),
      ]),
    );
  });

  it('updateStatistics uses cached statistics when timestamps are aligned', async () => {
    const remoteGetImpl = vi
      .fn()
      .mockResolvedValueOnce({
        data: { lastUpdated: 1700000000, activities: [{ id: 1 }] },
      })
      .mockResolvedValueOnce({
        data: { lastUpdated: 1700000000, statistics: [{ id: 'bike-1' }] },
      });

    const { updateStatistics, getAthlete, getActivities, processActivities } =
      await loadStatisticsModule({ remoteGetImpl });

    const result = await updateStatistics({} as any, '123');

    expect(result).toEqual([{ id: 'bike-1' }]);
    expect(getAthlete).not.toHaveBeenCalled();
    expect(getActivities).not.toHaveBeenCalled();
    expect(processActivities).not.toHaveBeenCalled();
  });

  it('recomputes when webhook activity data and statistics differ within one minute', async () => {
    const now = Math.floor(Date.now() / 1000);
    const updatedActivity = {
      id: 42,
      name: '* Ride',
      distance: 1000,
      moving_time: 100,
      sport_type: 'Ride',
      start_date_local: '2026-11-26T08:00:00Z',
      gear_id: 'bike-1',
      private_note: 'rearshifter',
      synced_at: now,
    };
    const remoteGetImpl = vi
      .fn()
      .mockResolvedValueOnce({
        data: { lastUpdated: now, activities: [updatedActivity] },
      })
      .mockResolvedValueOnce({
        data: {
          lastUpdated: now - 10,
          statistics: [{ id: 'bike-1', equipments: [] }],
        },
      });
    const getActivities = vi.fn().mockResolvedValue([]);

    const { updateStatistics, getAthlete } = await loadStatisticsModule({
      remoteGetImpl,
      getActivitiesImpl: getActivities,
      getAthleteImpl: vi
        .fn()
        .mockResolvedValue({ id: 123, bikes: [{ id: 'bike-1' }], shoes: [] }),
      getGearsImpl: vi.fn().mockReturnValue([{ id: 'bike-1', name: 'Bike' }]),
    });

    await updateStatistics({} as any, '123');

    expect(getAthlete).toHaveBeenCalled();
    expect(getActivities).toHaveBeenCalledWith(
      expect.anything(),
      [{ id: 'bike-1', name: 'Bike' }],
      null,
      now,
    );
  });

  it('forces a local recompute for webhook writes with equal timestamps', async () => {
    const now = Math.floor(Date.now() / 1000);
    const remoteGetImpl = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          lastUpdated: now,
          activities: [{ id: 1, sport_type: 'Ride' }],
        },
      })
      .mockResolvedValueOnce({
        data: { lastUpdated: now, statistics: [{ id: 'bike-1' }] },
      });
    const getActivities = vi.fn().mockResolvedValue([]);

    const { updateStatistics, getAthlete } = await loadStatisticsModule({
      remoteGetImpl,
      getActivitiesImpl: getActivities,
      getAthleteImpl: vi
        .fn()
        .mockResolvedValue({ id: 123, bikes: [{ id: 'bike-1' }], shoes: [] }),
      getGearsImpl: vi.fn().mockReturnValue([{ id: 'bike-1', name: 'Bike' }]),
    });

    await updateStatistics({} as any, '123', { forceRecompute: true });

    expect(getAthlete).toHaveBeenCalled();
    expect(getActivities).toHaveBeenCalledWith(
      expect.anything(),
      [{ id: 'bike-1', name: 'Bike' }],
      null,
      now,
    );
  });

  it('updateStatistics recomputes from scratch when no stored activities exist', async () => {
    const activities = [
      {
        id: 10,
        name: 'Ride',
        distance: 1000,
        moving_time: 100,
        type: 'Ride',
        start_date_local: '2026-01-01T00:00:00Z',
        gear_id: 'bike-1',
        private_note: '',
      },
    ];
    const remoteGetImpl = vi
      .fn()
      .mockResolvedValueOnce({ data: null })
      .mockResolvedValueOnce({ data: null });
    const getAthleteImpl = vi.fn().mockResolvedValue({ id: 123 });
    const getGearsImpl = vi.fn().mockReturnValue([{ id: 'bike-1', name: 'Bike' }]);
    const getActivitiesImpl = vi.fn().mockResolvedValue(activities);
    const saveRemoteImpl = vi.fn().mockResolvedValue({ success: true });

    const {
      updateStatistics,
      getActivities,
      processActivities,
      saveRemote,
      getAthlete,
    } = await loadStatisticsModule({
      remoteGetImpl,
      getAthleteImpl,
      getGearsImpl,
      getActivitiesImpl,
      saveRemoteImpl,
    });

    const result = await updateStatistics({} as any, '123');

    expect(getActivities).toHaveBeenCalledWith(
      expect.any(Object),
      [{ id: 'bike-1', name: 'Bike' }],
      null,
      null,
    );
    expect(processActivities).toHaveBeenCalledWith('123', activities);
    expect(saveRemote).toHaveBeenCalledTimes(1);
    expect(getAthlete).toHaveBeenCalledTimes(2);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: 'bike-1', distance: 1000, count: 1 });
  });

  it('updateStatistics merges new and stored activities when cache exists', async () => {
    const existing = [
      {
        id: 1,
        name: 'Old',
        distance: 500,
        moving_time: 50,
        type: 'Ride',
        sport_type: 'Ride',
        start_date_local: '2025-12-31T00:00:00Z',
        gear_id: 'bike-1',
        private_note: '',
      },
    ];
    const incoming = [
      {
        id: 2,
        name: 'New',
        distance: 1000,
        moving_time: 100,
        type: 'Ride',
        sport_type: 'Ride',
        start_date_local: '2026-01-01T00:00:00Z',
        gear_id: 'bike-1',
        private_note: '',
      },
    ];
    const remoteGetImpl = vi
      .fn()
      .mockResolvedValueOnce({
        data: { lastUpdated: 1700000000, activities: existing },
      })
      .mockResolvedValueOnce({
        data: { lastUpdated: 1690000000, statistics: [{ id: 'old' }] },
      });

    const getActivitiesImpl = vi.fn().mockResolvedValue(incoming);
    const processActivitiesImpl = vi.fn().mockResolvedValue(undefined);

    const { updateStatistics, getActivities, processActivities } =
      await loadStatisticsModule({
        remoteGetImpl,
        getAthleteImpl: vi.fn().mockResolvedValue({ id: 123 }),
        getGearsImpl: vi.fn().mockReturnValue([{ id: 'bike-1', name: 'Bike' }]),
        getActivitiesImpl,
        processActivitiesImpl,
        saveRemoteImpl: vi.fn().mockResolvedValue({ success: true }),
      });

    await updateStatistics({} as any, '123');

    expect(getActivities).toHaveBeenCalledWith(
      expect.any(Object),
      [{ id: 'bike-1', name: 'Bike' }],
      null,
      1700000000,
    );
    expect(processActivities).toHaveBeenCalledWith('123', [...incoming, ...existing]);
  });

  it('updateStatistics keeps a webhook write made during the fetch (no lost update)', async () => {
    // Snapshot lido no início do voo…
    const snapshot = [
      {
        id: 1,
        name: 'Old',
        distance: 500,
        moving_time: 50,
        type: 'Ride',
        sport_type: 'Ride',
        start_date_local: '2025-12-31T00:00:00Z',
        gear_id: 'bike-1',
        private_note: 'nota antiga',
      },
    ];
    // …o webhook atualizou id1 durante o fetch (a releitura dentro do lock
    // enxerga este estado)…
    const webhookWritten = [
      { ...snapshot[0], private_note: 'nota nova', synced_at: 300 },
    ];
    // …e o fetch (after=lastUpdated) só devolveu a atividade nova id2.
    const fetched = [
      {
        id: 2,
        name: 'New',
        distance: 1000,
        moving_time: 100,
        type: 'Ride',
        sport_type: 'Ride',
        start_date_local: '2026-01-01T00:00:00Z',
        gear_id: 'bike-1',
        private_note: '',
      },
    ];
    const remoteGetImpl = vi
      .fn()
      .mockResolvedValueOnce({
        data: { lastUpdated: 1700000000, activities: snapshot },
      })
      .mockResolvedValueOnce({ data: null });

    const processActivitiesImpl = vi.fn().mockResolvedValue(undefined);

    const { updateStatistics, getActivities, processActivities, logger } =
      await loadStatisticsModule({
        remoteGetImpl,
        getAthleteImpl: vi.fn().mockResolvedValue({ id: 123 }),
        getGearsImpl: vi.fn().mockReturnValue([
          { id: 'bike-1', name: 'Bike' },
        ]),
        getActivitiesImpl: vi.fn().mockResolvedValue(fetched),
        processActivitiesImpl,
        // Simula a releitura DENTRO do lock: a base visível no write é o
        // estado pós-webhook (não o snapshot antigo).
        withActivitiesWriteLockImpl: async (athleteId, fn) => {
          const next = await fn(webhookWritten);
          await processActivitiesImpl(athleteId, next);
          return next;
        },
      });

    await updateStatistics({} as any, '123');

    expect(getActivities).toHaveBeenCalledWith(
      expect.any(Object),
      [{ id: 'bike-1', name: 'Bike' }],
      null,
      1700000000,
    );

    const written = processActivities.mock.calls[0][1] as any[];
    // A nova entra, a escrita do webhook sobrevive — o write não pode
    // devolver o snapshot antigo (lost update).
    expect(written).toHaveLength(2);
    expect(written.find((a) => a.id === 2)).toBeDefined();
    expect(written.find((a) => a.id === 1)?.private_note).toBe('nota nova');

    // Radar da janela residual (decisão 2.7): base ≠ snapshot → resumo do
    // merge no log — 1 adicionada (id2), 1 mantida da base (id1-webhook),
    // 0 conflitos ganhos pelo delta, 0 removidas.
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        athleteId: '123',
        added: 1,
        keptFromBase: 1,
        deltaWins: 0,
        removed: 0,
      }),
      expect.stringContaining('divergiu'),
    );
  });

  it('updateStatistics aborts the recompute when the athlete was deleted mid-flight (LGPD)', async () => {
    const remoteGetImpl = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          lastUpdated: 1700000000,
          activities: [{ id: 1, sport_type: 'Ride' }],
        },
      })
      .mockResolvedValueOnce({ data: null });

    const { updateStatistics, saveRemote, logger } = await loadStatisticsModule(
      {
        remoteGetImpl,
        getAthleteImpl: vi.fn().mockResolvedValue({ id: 123 }),
        getGearsImpl: vi.fn().mockReturnValue([
          { id: 'bike-1', name: 'Bike' },
        ]),
        getActivitiesImpl: vi
          .fn()
          .mockResolvedValue([{ id: 2, sport_type: 'Ride' }]),
        // A guarda dentro do lock detectou a auth ausente → nada a gravar.
        withActivitiesWriteLockImpl: async () => null,
      },
    );

    const result = await updateStatistics({} as any, '123');

    expect(result).toEqual([]);
    expect(saveRemote).not.toHaveBeenCalled(); // statistics não recriada
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ athleteId: '123' }),
      expect.stringContaining('atleta sem auth'),
    );
  });

  it('processStatistics does not recreate the statistics key after the delete (LGPD)', async () => {
    const {
      processStatistics,
      saveRemote,
      getAthlete,
      rebuildEquipmentUsageAverages,
    } =
      await loadStatisticsModule({
        athleteStillExistsImpl: async () => false,
      });

    const result = await processStatistics({} as any, '123', [] as any);

    expect(result).toEqual([]);
    expect(saveRemote).not.toHaveBeenCalled();
    expect(getAthlete).not.toHaveBeenCalled();
    expect(rebuildEquipmentUsageAverages).not.toHaveBeenCalled();
  });

  it('backfill of unrecognized codes is skipped for a deleted athlete (LGPD)', async () => {
    const aligned = {
      lastUpdated: 1700000000,
      activities: [{ id: 1, sport_type: 'Ride', private_note: 'x y' }],
    };
    const remoteGetImpl = vi
      .fn()
      .mockResolvedValueOnce({ data: aligned })
      .mockResolvedValueOnce({
        data: { lastUpdated: 1700000000, statistics: [{ id: 'old' }] },
      });

    const { updateStatistics, getUnrecognizedCodes, saveUnrecognizedCodes } =
      await loadStatisticsModule({
        remoteGetImpl,
        athleteStillExistsImpl: async () => false,
      });

    const result = await updateStatistics({} as any, '123');

    // Cache válido continua sendo servido (backfill é best-effort)…
    expect(result).toEqual([{ id: 'old' }]);
    // …mas nenhum toque nas chaves de dado do atleta deletado.
    expect(getUnrecognizedCodes).not.toHaveBeenCalled();
    expect(saveUnrecognizedCodes).not.toHaveBeenCalled();
  });

  it('updateStatistics rebuilds from scratch when stored cache has legacy activities without sport_type', async () => {
    const existing = [
      {
        id: 1,
        name: 'Old',
        distance: 500,
        moving_time: 50,
        type: 'Ride',
        start_date_local: '2025-12-31T00:00:00Z',
        gear_id: 'bike-1',
        private_note: '',
      },
    ];
    const rebuilt = [
      {
        id: 2,
        name: 'New',
        distance: 1000,
        moving_time: 100,
        type: 'MountainBikeRide',
        sport_type: 'MountainBikeRide',
        start_date_local: '2026-01-01T00:00:00Z',
        gear_id: 'bike-1',
        private_note: '',
      },
    ];
    const remoteGetImpl = vi
      .fn()
      .mockResolvedValueOnce({
        data: { lastUpdated: 1700000000, activities: existing },
      })
      .mockResolvedValueOnce({
        data: { lastUpdated: 1690000000, statistics: [{ id: 'old' }] },
      });

    const getActivitiesImpl = vi.fn().mockResolvedValue(rebuilt);
    const processActivitiesImpl = vi.fn().mockResolvedValue(undefined);

    const { updateStatistics, getActivities, processActivities } =
      await loadStatisticsModule({
        remoteGetImpl,
        getAthleteImpl: vi.fn().mockResolvedValue({ id: 123 }),
        getGearsImpl: vi.fn().mockReturnValue([{ id: 'bike-1', name: 'Bike' }]),
        getActivitiesImpl,
        processActivitiesImpl,
        saveRemoteImpl: vi.fn().mockResolvedValue({ success: true }),
      });

    await updateStatistics({} as any, '123');

    expect(getActivities).toHaveBeenCalledWith(
      expect.any(Object),
      [{ id: 'bike-1', name: 'Bike' }],
      null,
      null,
    );
    expect(processActivities).toHaveBeenCalledWith('123', rebuilt);
  });

  it('processStatistics throws when saveRemote fails', async () => {
    const {
      processStatistics,
      saveRemote,
    } = await loadStatisticsModule({
      getAthleteImpl: vi.fn().mockResolvedValue({ id: 1 }),
      getGearsImpl: vi.fn().mockReturnValue([{ id: 'bike-1', name: 'Bike' }]),
      saveRemoteImpl: vi.fn().mockResolvedValue({
        success: false,
        error: 'failed',
      }),
    });

    await expect(
      processStatistics(
        {} as any,
        '123',
        [
          {
            id: 1,
            name: 'Ride',
            distance: 1000,
            moving_time: 100,
            type: 'Ride',
            start_date_local: '2026-01-01T00:00:00Z',
            gear_id: 'bike-1',
            private_note: '',
          },
        ] as any,
      ),
    ).rejects.toThrow('Erro ao processar estatísticas para 123');

    expect(saveRemote).toHaveBeenCalledTimes(1);
    expect(saveRemote.mock.calls[0][0]).toBe('strava:statistics:123');
  });

  it('updateStatistics rethrows when remote fetch fails', async () => {
    const remoteGetImpl = vi.fn().mockRejectedValue(new Error('remote down'));
    const { updateStatistics, logger } = await loadStatisticsModule({ remoteGetImpl });

    await expect(updateStatistics({} as any, '55')).rejects.toThrow('remote down');
    expect(logger.error).toHaveBeenCalledTimes(1);
  });

  // --- D14: relatório de códigos não reconhecidos ---

  const plainActivity = {
    id: 1,
    name: 'Ride',
    distance: 1000,
    moving_time: 100,
    type: 'Ride',
    start_date_local: '2026-01-01T00:00:00Z',
    gear_id: 'bike-1',
    private_note: '',
  };

  function alignedCacheRemoteGet(storedActivities: unknown[]) {
    return vi
      .fn()
      .mockResolvedValueOnce({
        data: { lastUpdated: 1700000000, activities: storedActivities },
      })
      .mockResolvedValueOnce({
        data: { lastUpdated: 1700000000, statistics: [{ id: 'bike-1' }] },
      });
  }

  it('processStatistics saves the unrecognized codes report best-effort', async () => {
    const { processStatistics, saveUnrecognizedCodes, getGears } =
      await loadStatisticsModule({
        getAthleteImpl: vi.fn().mockResolvedValue({ id: 1 }),
        getGearsImpl: vi.fn().mockReturnValue([{ id: 'bike-1', name: 'Bike' }]),
      });

    const result = await processStatistics({} as any, '123', [
      plainActivity,
    ] as any);

    expect(result).toHaveLength(1);
    expect(saveUnrecognizedCodes).toHaveBeenCalledWith('123', []);
    expect(getGears).toHaveBeenCalled();
  });

  it('rebuilds and saves usage averages from bikes after persisting statistics', async () => {
    const steps: string[] = [];
    const saveRemoteImpl = vi.fn(async () => {
      steps.push('statistics');
      return { success: true };
    });
    const rebuildEquipmentUsageAveragesImpl = vi.fn(async () => {
      steps.push('usage-averages');
      return null;
    });
    const { processStatistics } = await loadStatisticsModule({
      getAthleteImpl: vi.fn().mockResolvedValue({
        id: '123',
        bikes: [{ id: 'bike-1', name: 'Bike One' }],
        shoes: [{ id: 'shoe-1', name: 'Shoe One' }],
      }),
      getGearsImpl: vi.fn().mockReturnValue([
        { id: 'bike-1', name: 'Bike One' },
        { id: 'shoe-1', name: 'Shoe One' },
      ]),
      saveRemoteImpl,
      rebuildEquipmentUsageAveragesImpl,
    });

    await processStatistics({} as any, '123', [plainActivity] as any);

    expect(rebuildEquipmentUsageAveragesImpl).toHaveBeenCalledWith('123', [
      { id: 'bike-1', name: 'Bike One' },
    ]);
    expect(steps).toEqual(['statistics', 'usage-averages']);
  });

  it('processStatistics keeps stats when the report save fails', async () => {
    const saveUnrecognizedCodesImpl = vi
      .fn()
      .mockRejectedValue(new Error('redis down'));
    const { processStatistics, logger } = await loadStatisticsModule({
      getAthleteImpl: vi.fn().mockResolvedValue({ id: 1 }),
      getGearsImpl: vi.fn().mockReturnValue([{ id: 'bike-1', name: 'Bike' }]),
      saveUnrecognizedCodesImpl,
    });

    const result = await processStatistics({} as any, '123', [
      plainActivity,
    ] as any);

    expect(result).toHaveLength(1);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('processStatistics does not save the report when stats save fails', async () => {
    const { processStatistics, saveUnrecognizedCodes } =
      await loadStatisticsModule({
        getAthleteImpl: vi.fn().mockResolvedValue({ id: 1 }),
        getGearsImpl: vi.fn().mockReturnValue([{ id: 'bike-1', name: 'Bike' }]),
        saveRemoteImpl: vi.fn().mockResolvedValue({
          success: false,
          error: 'failed',
        }),
      });

    await expect(
      processStatistics({} as any, '123', [plainActivity] as any),
    ).rejects.toThrow('Erro ao processar estatísticas para 123');
    expect(saveUnrecognizedCodes).not.toHaveBeenCalled();
  });

  it('updateStatistics skips the backfill when the report key already exists', async () => {
    const { updateStatistics, saveUnrecognizedCodes, getAthlete } =
      await loadStatisticsModule({
        remoteGetImpl: alignedCacheRemoteGet([{ id: 1 }]),
        getUnrecognizedCodesImpl: vi.fn().mockResolvedValue([]),
      });

    const result = await updateStatistics({} as any, '123');

    expect(result).toEqual([{ id: 'bike-1' }]);
    expect(saveUnrecognizedCodes).not.toHaveBeenCalled();
    expect(getAthlete).not.toHaveBeenCalled();
  });

  it('updateStatistics backfills an empty report without calling Strava', async () => {
    const { updateStatistics, saveUnrecognizedCodes, getAthlete } =
      await loadStatisticsModule({
        remoteGetImpl: alignedCacheRemoteGet([{ id: 1 }]),
      });

    await updateStatistics({} as any, '123');

    // P2/A2: o backfill roda em background — espera o comportamento eventual
    // em vez de assumir que ele completou junto com o retorno.
    await vi.waitFor(() =>
      expect(saveUnrecognizedCodes).toHaveBeenCalledWith('123', []),
    );
    expect(getAthlete).not.toHaveBeenCalled();
  });

  it('updateStatistics backfills with gear names when cases exist', async () => {
    const storedActivities = [
      {
        ...plainActivity,
        id: 11,
        name: '* ride',
        start_date_local: '2026-01-02T00:00:00Z',
        private_note: 'troquei a chian',
      },
    ];
    const { updateStatistics, saveUnrecognizedCodes, getAthlete } =
      await loadStatisticsModule({
        remoteGetImpl: alignedCacheRemoteGet(storedActivities),
        getAthleteImpl: vi.fn().mockResolvedValue({ id: 123 }),
        getGearsImpl: vi.fn().mockReturnValue([{ id: 'bike-1', name: 'Bike A' }]),
      });

    await updateStatistics({} as any, '123');

    // P2/A2: backfill em background — asserções positivas esperam ele rodar.
    await vi.waitFor(() => {
      expect(getAthlete).toHaveBeenCalledTimes(1);
      expect(saveUnrecognizedCodes).toHaveBeenCalledWith('123', [
        {
          activityId: 11,
          gearName: 'Bike A',
          startDate: '2026-01-02T00:00:00Z',
          word: 'chian',
          suggestion: 'chain',
        },
      ]);
    });
  });

  it('updateStatistics keeps cached stats when the backfill fails', async () => {
    const getUnrecognizedCodesImpl = vi
      .fn()
      .mockRejectedValue(new Error('redis down'));
    const { updateStatistics, logger } = await loadStatisticsModule({
      remoteGetImpl: alignedCacheRemoteGet([{ id: 1 }]),
      getUnrecognizedCodesImpl,
    });

    const result = await updateStatistics({} as any, '123');

    expect(result).toEqual([{ id: 'bike-1' }]);
    // P2/A2: o warn é do backfill em background — espera o eventual.
    await vi.waitFor(() => expect(logger.warn).toHaveBeenCalledTimes(1));
  });

  // --- D14.1: auto-refresh do relatório (caminho B) ---

  const reportedCase = {
    activityId: 11,
    gearName: 'Bike A',
    startDate: '2026-01-02T00:00:00Z',
    word: 'chian',
    suggestion: 'chain',
  };

  const storedReportedActivity = {
    ...plainActivity,
    id: 11,
    name: '* ride',
    sport_type: 'Ride' as const,
    start_date_local: '2026-01-02T00:00:00Z',
    private_note: 'troquei a chian',
  };

  it('D14.1: skips the refresh while the throttle is active', async () => {
    const now = Math.floor(Date.now() / 1000);
    const fetchStravaActivity = vi.fn();
    const recordRefreshAttempt = vi.fn();

    const { updateStatistics, getAthlete } = await loadStatisticsModule({
      remoteGetImpl: alignedCacheRemoteGet([storedReportedActivity]),
      getStoredUnrecognizedCodesImpl: vi.fn().mockResolvedValue({
        lastUpdated: now - 120,
        codes: [reportedCase],
        lastRefreshAttempt: now - 60,
      }),
      getUnrecognizedCodesImpl: vi.fn().mockResolvedValue([reportedCase]),
      fetchStravaActivityImpl: fetchStravaActivity,
      recordRefreshAttemptImpl: recordRefreshAttempt,
    });

    const result = await updateStatistics({} as any, '123');

    expect(result).toEqual([{ id: 'bike-1' }]);
    expect(fetchStravaActivity).not.toHaveBeenCalled();
    expect(recordRefreshAttempt).not.toHaveBeenCalled();
    expect(getAthlete).not.toHaveBeenCalled(); // fast path intacto
  });

  it('D14.1: refreshes the reported note and forces recompute even when aligned', async () => {
    const freshActivities = [
      { ...storedReportedActivity, private_note: 'troquei a chain' },
    ];
    const remoteGetImpl = vi
      .fn()
      .mockResolvedValueOnce({
        data: { lastUpdated: 1700000000, activities: [storedReportedActivity] },
      })
      .mockResolvedValueOnce({
        data: { lastUpdated: 1700000000, statistics: [{ id: 'bike-1' }] },
      })
      .mockResolvedValueOnce({
        // relê pós-refresh: a nota já foi corrigida pelo processActivity
        data: { lastUpdated: 1700000100, activities: freshActivities },
      });
    const detail = {
      id: 11,
      name: '* ride',
      private_note: 'troquei a chain',
    };
    const fetchStravaActivity = vi.fn().mockResolvedValue(detail);
    const processActivity = vi.fn().mockResolvedValue(freshActivities);
    const recordRefreshAttempt = vi.fn();
    const report = {
      lastUpdated: 1700000000,
      codes: [reportedCase],
    };

    const {
      updateStatistics,
      apiRemoteStorageGet,
      getAthlete,
      getActivities,
      processActivities,
      saveRemote,
      saveUnrecognizedCodes,
    } = await loadStatisticsModule({
      remoteGetImpl,
      getAthleteImpl: vi.fn().mockResolvedValue({ id: 123 }),
      getGearsImpl: vi.fn().mockReturnValue([{ id: 'bike-1', name: 'Bike A' }]),
      getActivitiesImpl: vi.fn().mockResolvedValue([]),
      fetchStravaActivityImpl: fetchStravaActivity,
      processActivityImpl: processActivity,
      getStoredUnrecognizedCodesImpl: vi.fn().mockResolvedValue(report),
      recordRefreshAttemptImpl: recordRefreshAttempt,
    });

    const result = await updateStatistics({} as any, '123');

    // fetch + apply da atividade reportada
    expect(fetchStravaActivity).toHaveBeenCalledWith('11', expect.anything());
    expect(processActivity).toHaveBeenCalledWith(detail, '123');
    // tentativa carimbada ANTES do fetch
    expect(recordRefreshAttempt).toHaveBeenCalledWith('123', report);
    expect(recordRefreshAttempt.mock.invocationCallOrder[0]).toBeLessThan(
      fetchStravaActivity.mock.invocationCallOrder[0],
    );
    // relê o cache uma única vez após a mudança (3ª leitura)
    expect(apiRemoteStorageGet).toHaveBeenCalledTimes(3);
    // recálculo forçado mesmo com timestamps no mesmo minuto
    expect(getAthlete).toHaveBeenCalled();
    expect(getActivities).toHaveBeenCalledWith(
      expect.any(Object),
      [{ id: 'bike-1', name: 'Bike A' }],
      null,
      1700000100,
    );
    expect(processActivities).toHaveBeenCalledWith('123', freshActivities);
    expect(saveRemote).toHaveBeenCalledWith(
      'strava:statistics:123',
      expect.any(String),
    );
    // relatório regravado sem o caso (nota corrigida não gera caso)
    expect(saveUnrecognizedCodes).toHaveBeenCalledWith('123', []);
    expect(result).toHaveLength(1);
  });

  it('D14.1: keeps the fast path when the note did not change', async () => {
    const detail = {
      id: 11,
      name: '* ride',
      private_note: 'troquei a chian', // igual ao cache
    };
    const fetchStravaActivity = vi.fn().mockResolvedValue(detail);
    const recordRefreshAttempt = vi.fn();

    const {
      updateStatistics,
      getAthlete,
      processActivity,
      recordRefreshAttempt: stamped,
    } = await loadStatisticsModule({
      remoteGetImpl: alignedCacheRemoteGet([storedReportedActivity]),
      getStoredUnrecognizedCodesImpl: vi.fn().mockResolvedValue({
        lastUpdated: 1700000000,
        codes: [reportedCase],
      }),
      getUnrecognizedCodesImpl: vi.fn().mockResolvedValue([reportedCase]),
      fetchStravaActivityImpl: fetchStravaActivity,
      recordRefreshAttemptImpl: recordRefreshAttempt,
    });

    const result = await updateStatistics({} as any, '123');

    expect(result).toEqual([{ id: 'bike-1' }]);
    expect(stamped).toHaveBeenCalledWith('123', {
      lastUpdated: 1700000000,
      codes: [reportedCase],
    });
    expect(fetchStravaActivity).toHaveBeenCalledTimes(1);
    expect(processActivity).not.toHaveBeenCalled();
    expect(getAthlete).not.toHaveBeenCalled(); // fast path preservado
  });

  it('D14.1: tolerates fetch failures (best-effort)', async () => {
    const fetchStravaActivity = vi
      .fn()
      .mockRejectedValue(new Error('Strava API error: 404'));
    const recordRefreshAttempt = vi.fn();

    const { updateStatistics, getAthlete, logger } =
      await loadStatisticsModule({
        remoteGetImpl: alignedCacheRemoteGet([storedReportedActivity]),
        getStoredUnrecognizedCodesImpl: vi.fn().mockResolvedValue({
          lastUpdated: 1700000000,
          codes: [reportedCase],
        }),
        getUnrecognizedCodesImpl: vi.fn().mockResolvedValue([reportedCase]),
        fetchStravaActivityImpl: fetchStravaActivity,
        recordRefreshAttemptImpl: recordRefreshAttempt,
      });

    const result = await updateStatistics({} as any, '123');

    expect(result).toEqual([{ id: 'bike-1' }]);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    // tentativa registrada mesmo com o fetch falhando (gravada antes)
    expect(recordRefreshAttempt).toHaveBeenCalledTimes(1);
    expect(getAthlete).not.toHaveBeenCalled();
  });

  it('D14.1: does not fetch or insert a reported activity missing from the cache', async () => {
    const fetchStravaActivity = vi.fn();
    const recordRefreshAttempt = vi.fn();

    const { updateStatistics, getAthlete, processActivity } =
      await loadStatisticsModule({
        remoteGetImpl: alignedCacheRemoteGet([storedReportedActivity]),
        getStoredUnrecognizedCodesImpl: vi.fn().mockResolvedValue({
          lastUpdated: 1700000000,
          codes: [{ ...reportedCase, activityId: 999 }], // fora do cache
        }),
        getUnrecognizedCodesImpl: vi.fn().mockResolvedValue([
          { ...reportedCase, activityId: 999 },
        ]),
        fetchStravaActivityImpl: fetchStravaActivity,
        recordRefreshAttemptImpl: recordRefreshAttempt,
      });

    const result = await updateStatistics({} as any, '123');

    expect(result).toEqual([{ id: 'bike-1' }]);
    expect(fetchStravaActivity).not.toHaveBeenCalled();
    expect(processActivity).not.toHaveBeenCalled();
    expect(recordRefreshAttempt).toHaveBeenCalledTimes(1);
    expect(getAthlete).not.toHaveBeenCalled();
  });

  it('D14.1: tolerates report read failures (best-effort)', async () => {
    const getStoredUnrecognizedCodes = vi
      .fn()
      .mockRejectedValue(new Error('redis down'));
    const fetchStravaActivity = vi.fn();

    const { updateStatistics, logger } = await loadStatisticsModule({
      remoteGetImpl: alignedCacheRemoteGet([storedReportedActivity]),
      getStoredUnrecognizedCodesImpl: getStoredUnrecognizedCodes,
      fetchStravaActivityImpl: fetchStravaActivity,
    });

    const result = await updateStatistics({} as any, '123');

    expect(result).toEqual([{ id: 'bike-1' }]);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(fetchStravaActivity).not.toHaveBeenCalled();
  });

  it('D14.1: still refreshes when recording the attempt fails', async () => {
    const detail = {
      id: 11,
      name: '* ride',
      private_note: 'troquei a chian',
    };
    const fetchStravaActivity = vi.fn().mockResolvedValue(detail);
    const recordRefreshAttempt = vi
      .fn()
      .mockRejectedValue(new Error('redis down'));

    const { updateStatistics, logger } = await loadStatisticsModule({
      remoteGetImpl: alignedCacheRemoteGet([storedReportedActivity]),
      getStoredUnrecognizedCodesImpl: vi.fn().mockResolvedValue({
        lastUpdated: 1700000000,
        codes: [reportedCase],
      }),
      getUnrecognizedCodesImpl: vi.fn().mockResolvedValue([reportedCase]),
      fetchStravaActivityImpl: fetchStravaActivity,
      recordRefreshAttemptImpl: recordRefreshAttempt,
    });

    const result = await updateStatistics({} as any, '123');

    expect(result).toEqual([{ id: 'bike-1' }]);
    expect(recordRefreshAttempt).toHaveBeenCalledTimes(1);
    expect(fetchStravaActivity).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('D14.1: exits early when the report has no cases', async () => {
    const fetchStravaActivity = vi.fn();
    const recordRefreshAttempt = vi.fn();

    const { updateStatistics, getAthlete } = await loadStatisticsModule({
      remoteGetImpl: alignedCacheRemoteGet([storedReportedActivity]),
      getStoredUnrecognizedCodesImpl: vi.fn().mockResolvedValue({
        lastUpdated: 1700000000,
        codes: [],
      }),
      getUnrecognizedCodesImpl: vi.fn().mockResolvedValue([]),
      fetchStravaActivityImpl: fetchStravaActivity,
      recordRefreshAttemptImpl: recordRefreshAttempt,
    });

    const result = await updateStatistics({} as any, '123');

    expect(result).toEqual([{ id: 'bike-1' }]);
    expect(fetchStravaActivity).not.toHaveBeenCalled();
    expect(recordRefreshAttempt).not.toHaveBeenCalled();
    expect(getAthlete).not.toHaveBeenCalled();
  });

  it('D14.1: applies the change when only the name changed (note fields absent)', async () => {
    const storedNoNote = {
      id: 11,
      name: '* ride',
      distance: 1000,
      moving_time: 100,
      type: 'Ride',
      sport_type: 'Ride',
      start_date_local: '2026-01-02T00:00:00Z',
      gear_id: 'bike-1',
      // sem private_note — cobre o nullish dos dois lados da comparação
    };
    const fresh = [{ ...storedNoNote, name: '* ride (novo)' }];
    const detail = { id: 11, name: '* ride (novo)' }; // sem private_note
    const remoteGetImpl = vi
      .fn()
      .mockResolvedValueOnce({
        data: { lastUpdated: 1700000000, activities: [storedNoNote] },
      })
      .mockResolvedValueOnce({
        data: { lastUpdated: 1700000000, statistics: [{ id: 'bike-1' }] },
      })
      .mockResolvedValueOnce({
        data: { lastUpdated: 1700000100, activities: fresh },
      });
    const fetchStravaActivity = vi.fn().mockResolvedValue(detail);
    const processActivity = vi.fn().mockResolvedValue(fresh);

    const { updateStatistics, getAthlete, processActivity: applied } =
      await loadStatisticsModule({
        remoteGetImpl,
        getStoredUnrecognizedCodesImpl: vi.fn().mockResolvedValue({
          lastUpdated: 1700000000,
          codes: [reportedCase],
        }),
        getUnrecognizedCodesImpl: vi.fn().mockResolvedValue([reportedCase]),
        fetchStravaActivityImpl: fetchStravaActivity,
        processActivityImpl: processActivity,
      });

    await updateStatistics({} as any, '123');

    expect(fetchStravaActivity).toHaveBeenCalledWith('11', expect.anything());
    expect(applied).toHaveBeenCalledWith(detail, '123');
    expect(getAthlete).toHaveBeenCalled(); // recompute forçado
  });

  it('D14.1: does not force recompute when the write fails', async () => {
    const detail = {
      id: 11,
      name: '* ride',
      private_note: 'troquei a chain', // mudou, mas a gravação falha
    };
    const fetchStravaActivity = vi.fn().mockResolvedValue(detail);
    const processActivity = vi.fn().mockResolvedValue(null); // falha interna

    const {
      updateStatistics,
      apiRemoteStorageGet,
      getAthlete,
      processActivity: applied,
    } = await loadStatisticsModule({
      remoteGetImpl: alignedCacheRemoteGet([storedReportedActivity]),
      getStoredUnrecognizedCodesImpl: vi.fn().mockResolvedValue({
        lastUpdated: 1700000000,
        codes: [reportedCase],
      }),
      getUnrecognizedCodesImpl: vi.fn().mockResolvedValue([reportedCase]),
      fetchStravaActivityImpl: fetchStravaActivity,
      processActivityImpl: processActivity,
    });

    const result = await updateStatistics({} as any, '123');

    expect(result).toEqual([{ id: 'bike-1' }]);
    expect(applied).toHaveBeenCalledWith(detail, '123');
    // sem gravação → sem relê e sem recálculo forçado
    expect(apiRemoteStorageGet).toHaveBeenCalledTimes(2);
    expect(getAthlete).not.toHaveBeenCalled();
  });

  it('D14.1: fetches each reported activity once even with two reported words', async () => {
    const detail = {
      id: 11,
      name: '* ride',
      private_note: 'troquei a chian', // igual ao cache — sem mudança
    };
    const fetchStravaActivity = vi.fn().mockResolvedValue(detail);
    const recordRefreshAttempt = vi.fn();
    const twoCases = [
      reportedCase,
      { ...reportedCase, word: 'reviw', suggestion: 'review' },
    ];

    const { updateStatistics, getAthlete } = await loadStatisticsModule({
      remoteGetImpl: alignedCacheRemoteGet([storedReportedActivity]),
      getStoredUnrecognizedCodesImpl: vi.fn().mockResolvedValue({
        lastUpdated: 1700000000,
        codes: twoCases,
      }),
      getUnrecognizedCodesImpl: vi.fn().mockResolvedValue(twoCases),
      fetchStravaActivityImpl: fetchStravaActivity,
      recordRefreshAttemptImpl: recordRefreshAttempt,
    });

    const result = await updateStatistics({} as any, '123');

    expect(result).toEqual([{ id: 'bike-1' }]);
    // mesma atividade (11) em duas linhas do relatório → um único fetch
    expect(fetchStravaActivity).toHaveBeenCalledTimes(1);
    expect(fetchStravaActivity).toHaveBeenCalledWith('11', expect.anything());
    expect(getAthlete).not.toHaveBeenCalled(); // sem mudança → fast path intacto
  });
});

describe('statistics single-flight (item 3)', () => {
  const ride = {
    id: 10,
    name: 'Ride',
    distance: 100,
    moving_time: 10,
    type: 'Ride',
    sport_type: 'Ride',
    start_date_local: '2026-01-01T00:00:00Z',
    gear_id: 'bike-1',
    private_note: '',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('concurrent calls in the same process share one flight (Map dedupe)', async () => {
    const getActivitiesImpl = vi.fn().mockResolvedValue([ride]);
    const { updateStatistics, getActivities, saveRemote, redisDel } =
      await loadStatisticsModule({
        // Sem cache → recompute (é o corpo do voo que tem que rodar 1×).
        remoteGetImpl: vi.fn().mockResolvedValue({ data: null }),
        getAthleteImpl: vi.fn().mockResolvedValue({ id: 123 }),
        getGearsImpl: vi.fn().mockReturnValue([
          { id: 'bike-1', name: 'Bike' },
        ]),
        getActivitiesImpl,
      });

    const [first, second] = await Promise.all([
      updateStatistics({} as any, '123'),
      updateStatistics({} as any, '123'),
    ]);

    // Um voo só: uma busca ao Strava, uma gravação — e os dois chamadores
    // recebem o mesmo resultado.
    expect(getActivities).toHaveBeenCalledTimes(1);
    expect(saveRemote).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
    expect(first.length).toBeGreaterThan(0);
    // Lock adquirida no início e liberada no finally.
    expect(redisDel).toHaveBeenCalledWith('strava:lock:statistics:123');
  });

  it('runs a forced recompute after an older statistics flight completes', async () => {
    let releaseFirstFetch!: (activities: typeof ride[]) => void;
    const firstFetch = new Promise<typeof ride[]>((resolve) => {
      releaseFirstFetch = resolve;
    });
    const getActivitiesImpl = vi
      .fn()
      .mockImplementationOnce(() => firstFetch)
      .mockResolvedValue([ride]);
    const { updateStatistics, getActivities } = await loadStatisticsModule({
      remoteGetImpl: vi.fn().mockResolvedValue({ data: null }),
      getAthleteImpl: vi.fn().mockResolvedValue({
        id: 123,
        bikes: [{ id: 'bike-1', name: 'Bike' }],
        shoes: [],
      }),
      getGearsImpl: vi.fn().mockReturnValue([{ id: 'bike-1', name: 'Bike' }]),
      getActivitiesImpl,
    });

    const existingFlight = updateStatistics({} as any, '123');
    await vi.waitFor(() => expect(getActivities).toHaveBeenCalledTimes(1));
    const forcedFlight = updateStatistics({} as any, '123', {
      forceRecompute: true,
    });

    releaseFirstFetch([ride]);
    await Promise.all([existingFlight, forcedFlight]);

    expect(getActivities).toHaveBeenCalledTimes(2);
  });

  it('busy lock in another instance serves the fresh cache without recomputing', async () => {
    const freshStats = [{ id: 'bike-1' }];
    const remoteGetImpl = vi.fn().mockImplementation(async () => ({
      data: {
        lastUpdated: Math.floor(Date.now() / 1000),
        statistics: freshStats,
      },
    }));
    const { updateStatistics, getActivities, logger } =
      await loadStatisticsModule({
        remoteGetImpl,
        statisticsLockSetImpl: vi.fn().mockResolvedValue(null), // lock ocupada (outra instância)
      });

    const result = await updateStatistics({} as any, '123');

    expect(result).toEqual(freshStats);
    expect(getActivities).not.toHaveBeenCalled(); // não recomputa
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ athleteId: '123' }),
      expect.stringContaining('já gravou'),
    );
  });

  it('does not serve another instance cache for a forced recompute', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'], now: 1_800_000_000_000 });
    try {
      const getActivities = vi.fn().mockResolvedValue([ride]);
      const { updateStatistics } = await loadStatisticsModule({
        remoteGetImpl: vi.fn().mockResolvedValue({
          data: {
            lastUpdated: 1_800_000_000,
            activities: [ride],
            statistics: [{ id: 'stale' }],
          },
        }),
        getAthleteImpl: vi.fn().mockResolvedValue({
          id: 123,
          bikes: [{ id: 'bike-1', name: 'Bike' }],
          shoes: [],
        }),
        getGearsImpl: vi.fn().mockReturnValue([{ id: 'bike-1', name: 'Bike' }]),
        getActivitiesImpl: getActivities,
        statisticsLockSetImpl: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValue('OK'),
      });

      const promise = updateStatistics({} as any, '123', {
        forceRecompute: true,
      });
      await vi.advanceTimersByTimeAsync(500);
      const result = await promise;

      expect(getActivities).toHaveBeenCalledTimes(1);
      expect(result[0].id).toBe('bike-1');
    } finally {
      vi.useRealTimers();
    }
  });

  it('after the 30s cap a busy lock serves the existing cache (stale-ok)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'], now: 1_800_000_000_000 });
    try {
      const staleStats = [{ id: 'stale' }];
      const remoteGetImpl = vi.fn().mockResolvedValue({
        data: { lastUpdated: 1, statistics: staleStats }, // bem antigo
      });
      const { updateStatistics, getActivities, logger } =
        await loadStatisticsModule({
          remoteGetImpl,
          statisticsLockSetImpl: vi.fn().mockResolvedValue(null), // lock ocupada (outra instância)
        });

      const promise = updateStatistics({} as any, '123');
      await vi.advanceTimersByTimeAsync(31_000);
      const result = await promise;

      expect(result).toEqual(staleStats);
      expect(getActivities).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledWith(
        expect.objectContaining({ athleteId: '123' }),
        expect.stringContaining('stale-ok'),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('after the cap with no cache (first sync) it computes lockless', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'], now: 1_800_000_000_000 });
    try {
      const { updateStatistics, getActivities, logger } =
        await loadStatisticsModule({
          remoteGetImpl: vi.fn().mockResolvedValue({ data: null }), // sem cache
          statisticsLockSetImpl: vi.fn().mockResolvedValue(null), // lock ocupada (outra instância)
          getAthleteImpl: vi.fn().mockResolvedValue({ id: 123 }),
          getGearsImpl: vi.fn().mockReturnValue([
            { id: 'bike-1', name: 'Bike' },
          ]),
          getActivitiesImpl: vi.fn().mockResolvedValue([ride]),
        });

      const promise = updateStatistics({} as any, '123');
      await vi.advanceTimersByTimeAsync(31_000);
      const result = await promise;

      expect(getActivities).toHaveBeenCalledTimes(1); // calculou mesmo assim
      expect(result.length).toBeGreaterThan(0);
      expect(logger.warn).toHaveBeenCalledWith(
        expect.objectContaining({ athleteId: '123' }),
        expect.stringContaining('sem lock'),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('a redis failure on the lock degrades to lockless immediately (no 30s stall)', async () => {
    const { updateStatistics, getActivities, redisSet } =
      await loadStatisticsModule({
        remoteGetImpl: vi.fn().mockResolvedValue({ data: null }),
        statisticsLockSetImpl: vi
          .fn()
          .mockRejectedValue(new Error('redis down')),
        getAthleteImpl: vi.fn().mockResolvedValue({ id: 123 }),
        getGearsImpl: vi.fn().mockReturnValue([
          { id: 'bike-1', name: 'Bike' },
        ]),
        getActivitiesImpl: vi.fn().mockResolvedValue([ride]),
      });

    // Sem I/O não há o que esperar: vai direto para o corpo (um teste de
    // 5s estouraria se isso virasse a espera de 30s).
    const result = await updateStatistics({} as any, '123');

    expect(redisSet).toHaveBeenCalledTimes(1);
    expect(getActivities).toHaveBeenCalledTimes(1);
    expect(result.length).toBeGreaterThan(0);
  });
});
