import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  mockPost: vi.fn(),
  mockLoggerInfo: vi.fn(),
  mockLoggerError: vi.fn(),
}));

vi.mock('../../../src/services/api', () => ({
  apiRemoteStorage: {
    post: mocks.mockPost,
  },
}));

vi.mock('../../../src/services/logger', () => ({
  getLogger: () => ({
    info: mocks.mockLoggerInfo,
    error: mocks.mockLoggerError,
  }),
}));

import {
  mergeActivities,
  mergeGearStats,
  saveRemote,
  updateActivityInArray,
} from '../../../src/services/utils';
import { sameStravaId } from '../../../src/services/strava-ids';

describe('utils service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  it('updates existing activity by id', () => {
    const existing = [
      {
        id: 1,
        name: 'A',
        distance: 1000,
        moving_time: 100,
        type: 'Ride',
        start_date_local: '2026-01-01T00:00:00Z',
        gear_id: 'g1',
        private_note: '',
      },
    ] as any[];

    const result = updateActivityInArray(
      { id: 1, name: 'A2', distance: 2000 },
      existing as any,
    );
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('A2');
    expect(result[0].distance).toBe(2000);
  });

  it('updates one activity and keeps other items unchanged', () => {
    const existing = [
      {
        id: 1,
        name: 'A',
        distance: 1000,
        moving_time: 100,
        type: 'Ride',
        start_date_local: '2026-01-01T00:00:00Z',
        gear_id: 'g1',
        private_note: '',
      },
      {
        id: 2,
        name: 'B',
        distance: 1500,
        moving_time: 150,
        type: 'Ride',
        start_date_local: '2026-01-02T00:00:00Z',
        gear_id: 'g1',
        private_note: '',
      },
    ] as any[];

    const result = updateActivityInArray(
      { id: 1, name: 'A2', distance: 2000 },
      existing as any,
    );
    expect(result).toHaveLength(2);
    // Fase 4: a entrada nova é escrita como string canônica; a legada em
    // number segue intacta — `sameStravaId` casa os dois formatos.
    expect(result.find((a) => sameStravaId(a.id, 1))?.name).toBe('A2');
    expect(result.find((a) => sameStravaId(a.id, 2))?.name).toBe('B');
  });

  it('prepends new activity when id does not exist', () => {
    const existing = [
      {
        id: 1,
        name: 'A',
        distance: 1000,
        moving_time: 100,
        type: 'Ride',
        start_date_local: '2026-01-01T00:00:00Z',
        gear_id: 'g1',
        private_note: '',
      },
    ] as any[];

    const result = updateActivityInArray(
      {
        id: 2,
        name: 'B',
        distance: 500,
        moving_time: 50,
        start_date_local: '2026-01-02T00:00:00Z',
        gear_id: 'g2',
      },
      existing as any,
    );
    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('2'); // Fase 4: escrita canônica string
  });

  it('prepends parsed defaults when incoming activity has missing fields', () => {
    const result = updateActivityInArray({} as any, []);
    expect(result[0]).toMatchObject({
      id: '0', // Fase 4: `stravaIdOf` normaliza a string canônica
      name: '',
      distance: 0,
      moving_time: 0,
      type: null,
      start_date_local: '',
      gear_id: '',
      private_note: '',
    });
  });

  it('merges activities and keeps newest by id', () => {
    const existing = [
      {
        id: 1,
        name: 'Old',
        distance: 1000,
        moving_time: 100,
        type: 'Ride',
        start_date_local: '2026-01-01T00:00:00Z',
        gear_id: 'g1',
        private_note: '',
      },
      {
        id: 2,
        name: 'Stay',
        distance: 500,
        moving_time: 50,
        type: 'Ride',
        start_date_local: '2026-01-02T00:00:00Z',
        gear_id: 'g1',
        private_note: '',
      },
    ] as any[];
    const incoming = [
      {
        id: '1',
        name: 'New',
        distance: 1500,
        moving_time: 150,
        type: 'Ride',
        start_date_local: '2026-01-03T00:00:00Z',
        gear_id: 'g1',
        private_note: '',
      },
    ] as any[];

    const merged = mergeActivities(incoming as any, existing as any);
    expect(merged).toHaveLength(2);
    expect(merged.find((a) => a.id === '1')?.name).toBe('New');
    expect(merged[0].start_date_local).toBe('2026-01-03T00:00:00Z');
  });

  it('merges gear stats summing metrics for duplicated gear ids', () => {
    const previous = [
      {
        id: 'g1',
        name: 'Bike',
        distance: 1000,
        movingTime: 100,
        activityType: 'Ride',
        count: 1,
        equipments: [{ id: 'chain', caption: '', show: '' }],
      },
    ] as any[];
    const incoming = [
      {
        id: 'g1',
        name: 'Bike',
        distance: 2000,
        movingTime: 200,
        activityType: 'Ride',
        count: 2,
        equipments: [{ id: 'tire', caption: '', show: '' }],
      },
      {
        id: 'g2',
        name: 'Road',
        distance: 500,
        movingTime: 50,
        activityType: 'Ride',
        count: 1,
        equipments: [],
      },
    ] as any[];

    const result = mergeGearStats(previous as any, incoming as any);
    expect(result).toHaveLength(2);
    const g1 = result.find((g) => g.id === 'g1')!;
    expect(g1.distance).toBe(3000);
    expect(g1.movingTime).toBe(300);
    expect(g1.count).toBe(3);
    expect(g1.equipments).toHaveLength(2);
  });

  it('saveRemote returns success on 2xx response', async () => {
    mocks.mockPost.mockResolvedValueOnce({ status: 200, statusText: 'OK' });
    const result = await saveRemote('key-1', { foo: 'bar' });
    expect(result.success).toBe(true);
    expect(result.data).toEqual({ foo: 'bar' });
    expect(mocks.mockLoggerInfo).toHaveBeenCalledTimes(1);
  });

  it('saveRemote returns failure when API responds with non-2xx status', async () => {
    mocks.mockPost.mockResolvedValueOnce({ status: 500, statusText: 'Internal' });
    const result = await saveRemote('key-2', { foo: 'bar' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('HTTP 500');
    expect(mocks.mockLoggerError).toHaveBeenCalledTimes(1);
  });

  it('saveRemote returns failure for invalid input', async () => {
    const result = await saveRemote('', { foo: 'bar' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('Dados inválidos');
    expect(mocks.mockLoggerError).toHaveBeenCalledTimes(1);
  });

  it('saveRemote maps non-Error failures to unknown error message', async () => {
    mocks.mockPost.mockRejectedValueOnce('plain failure');
    const result = await saveRemote('key-3', { foo: 'bar' });
    expect(result.success).toBe(false);
    expect(result.error).toBe('Erro desconhecido');
  });

  // ——— Fase 4 do plano 64-bit: formatos mistos no cache ———
  //
  // O cache legado guarda `number` e a escrita nova grava `string`. Com
  // `===`/`Map<number>`, 111 e '111' eram ids diferentes: o update
  // duplicava em vez de atualizar e o merge virava duas entradas.

  it('updateActivityInArray updates a legacy number id from a string id (no duplicate)', () => {
    const existing = [
      {
        id: 111,
        name: 'Legada',
        distance: 1000,
        moving_time: 100,
        type: 'Ride',
        start_date_local: '2026-01-01T00:00:00Z',
        gear_id: 'g1',
        private_note: 'antiga',
      },
    ] as any[];

    const result = updateActivityInArray(
      { id: '111', name: 'Nova', private_note: 'nova' },
      existing as any,
    );

    expect(result).toHaveLength(1); // `===` puro duplicaria a atividade
    expect(result[0].name).toBe('Nova');
    expect(result[0].private_note).toBe('nova');
  });

  it('updateActivityInArray keeps the exact id_str above 2^53', () => {
    const stored = '9007199254740993';
    const existing = [
      {
        id: stored,
        name: 'Legada',
        distance: 1000,
        moving_time: 100,
        type: 'Ride',
        start_date_local: '2026-01-01T00:00:00Z',
        gear_id: 'g1',
        private_note: '',
      },
    ] as any[];

    // Resposta REST: number já arredondado no JSON + `id_str` exato (Fase 3).
    const result = updateActivityInArray(
      { id: 9007199254740992, id_str: stored, name: 'Nova' },
      existing as any,
    );

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe(stored); // nunca regrava o arredondado
    expect(result[0].name).toBe('Nova');
  });

  it('mergeActivities dedupes number × string of the same id', () => {
    const existing = [
      {
        id: 111,
        name: 'Legada',
        distance: 1000,
        moving_time: 100,
        type: 'Ride',
        start_date_local: '2026-01-01T00:00:00Z',
        gear_id: 'g1',
        private_note: '',
      },
    ] as any[];
    const incoming = [
      {
        id: '111',
        name: 'Nova',
        distance: 1500,
        moving_time: 150,
        type: 'Ride',
        start_date_local: '2026-01-02T00:00:00Z',
        gear_id: 'g1',
        private_note: '',
      },
    ] as any[];

    const merged = mergeActivities(incoming as any, existing as any);
    expect(merged).toHaveLength(1); // Map<string> deduplica os dois formatos
    expect(merged[0].name).toBe('Nova'); // start_date_local mais novo vence
  });
});
