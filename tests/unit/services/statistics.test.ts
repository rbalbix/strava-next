import { describe, expect, it } from 'vitest';
import { vi } from 'vitest';

vi.mock('../../../src/services/redis', () => ({
  default: {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
    exists: vi.fn(),
    incr: vi.fn(),
    expire: vi.fn(),
    setex: vi.fn(),
  },
}));

import { createStatistics, mergeForRecompute } from '../../../src/services/statistics';

describe('statistics.createStatistics', () => {
  it('returns one gear stat with aggregated count, distance and moving time', () => {
    const activities = [
      {
        id: 1,
        name: 'Ride 1',
        distance: 1000,
        moving_time: 100,
        type: 'Ride',
        start_date_local: '2026-01-01T00:00:00Z',
        gear_id: 'bike-1',
        private_note: '',
      },
      {
        id: 2,
        name: 'Ride 2',
        distance: 2000,
        moving_time: 200,
        type: 'Ride',
        start_date_local: '2026-01-02T00:00:00Z',
        gear_id: 'bike-1',
        private_note: '',
      },
    ] as any[];

    const gears = [{ id: 'bike-1', name: 'Bike One' }] as any[];
    const result = createStatistics(activities as any, gears as any);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: 'bike-1',
      name: 'Bike One',
      count: 2,
      distance: 3000,
      movingTime: 300,
    });
  });

  it('ignores standalone review-equipment match when "review" word is not isolated', () => {
    const activities = [
      {
        id: 1,
        name: '* service',
        distance: 1000,
        moving_time: 100,
        type: 'Ride',
        start_date_local: '2026-01-03T00:00:00Z',
        gear_id: 'bike-1',
        private_note: 'reviewx lub',
      },
    ] as any[];
    const gears = [{ id: 'bike-1', name: 'Bike One' }] as any[];

    const result = createStatistics(activities as any, gears as any);
    const equipments = result[0]?.equipments ?? [];
    const hasReview = equipments.some((e) => e.id === 'review');
    const hasLub = equipments.some((e) => e.id === 'lub');

    expect(hasReview).toBe(false);
    expect(hasLub).toBe(true);
  });

  it('marks tubeless and avoids registering tube/front/rear tube', () => {
    const activities = [
      {
        id: 1,
        name: '* tubeless',
        distance: 1500,
        moving_time: 150,
        type: 'Ride',
        start_date_local: '2026-01-04T00:00:00Z',
        gear_id: 'bike-1',
        private_note: 'tubeless tubes fronttube reartube',
      },
    ] as any[];
    const gears = [{ id: 'bike-1', name: 'Bike One' }] as any[];

    const result = createStatistics(activities as any, gears as any);
    const equipmentIds = result[0]?.equipments.map((e) => e.id) ?? [];

    expect(equipmentIds).toContain('tubeless');
    expect(equipmentIds).toContain('tubes');
    expect(equipmentIds).not.toContain('fronttube');
    expect(equipmentIds).not.toContain('reartube');
  });

  it('does not return gears without distance', () => {
    const activities = [
      {
        id: 1,
        name: 'Walk',
        distance: 0,
        moving_time: 100,
        type: 'Walk',
        start_date_local: '2026-01-01T00:00:00Z',
        gear_id: 'bike-1',
        private_note: '',
      },
    ] as any[];
    const gears = [{ id: 'bike-1', name: 'Bike One' }] as any[];

    const result = createStatistics(activities as any, gears as any);
    expect(result).toHaveLength(0);
  });

  it('returns gear without activities so the empty card can render (D15)', () => {
    const result = createStatistics([] as any, [
      { id: 'bike-new', name: 'Bike New' },
    ] as any);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: 'bike-new',
      count: 0,
      distance: 0,
      activityType: null,
      equipments: [],
    });
  });

  it('registers pair items and suppresses single related components', () => {
    const activities = [
      {
        id: 2,
        name: '* pair components',
        distance: 1500,
        moving_time: 150,
        type: 'Ride',
        start_date_local: '2026-01-05T00:00:00Z',
        gear_id: 'bike-1',
        private_note: 'brakes lights suspension newshock review',
      },
      {
        id: 1,
        name: '* single components',
        distance: 500,
        moving_time: 50,
        type: 'Ride',
        start_date_local: '2026-01-04T00:00:00Z',
        gear_id: 'bike-1',
        private_note:
          'frontbrake rearbrake frontlight rearlight suspareview suspakit shockreview shockkit',
      },
    ] as any[];
    const gears = [{ id: 'bike-1', name: 'Bike One' }] as any[];

    const result = createStatistics(activities as any, gears as any);
    const ids = result[0]?.equipments.map((e) => e.id) ?? [];

    expect(ids).toContain('brakes');
    expect(ids).not.toContain('frontbrake');
    expect(ids).not.toContain('rearbrake');
    // emenda ADR 0001 (2026-11-18): par de luzes suprime os singles
    expect(ids).toContain('lights');
    expect(ids).not.toContain('frontlight');
    expect(ids).not.toContain('rearlight');
    expect(ids).toContain('suspension');
    expect(ids).not.toContain('suspareview');
    expect(ids).not.toContain('suspakit');
    expect(ids).toContain('newshock');
    expect(ids).not.toContain('shockreview');
    expect(ids).not.toContain('shockkit');
    expect(ids).toContain('review');
  });
});

describe('statistics.createStatistics D14 — matching tolerante', () => {
  const gears = [{ id: 'bike-1', name: 'Bike One' }] as any[];

  function idsFor(privateNote: string) {
    const activities = [
      {
        id: 1,
        name: '* service',
        distance: 1000,
        moving_time: 100,
        type: 'Ride',
        start_date_local: '2026-01-03T00:00:00Z',
        gear_id: 'bike-1',
        private_note: privateNote,
      },
    ] as any[];

    const result = createStatistics(activities as any, gears as any);
    return (result[0]?.equipments ?? []).map((e) => e.id);
  }

  it('matches case-insensitive (CHAIN registra)', () => {
    expect(idsFor('CHAIN')).toContain('chain');
    expect(idsFor('Chain')).toContain('chain');
  });

  it('matches PT synonyms (corrente registra chain)', () => {
    expect(idsFor('troquei a corrente')).toContain('chain');
    expect(idsFor('freios velhos')).toContain('brakes');
    expect(idsFor('pneu furado')).toContain('tires');
  });

  it('superstrings still register and stay silent (chainn registra chain)', () => {
    expect(idsFor('chainn')).toContain('chain');
    expect(idsFor('reviewx lub')).toContain('lub');
  });

  it('isolated PT review form registers review', () => {
    expect(idsFor('revisão completa')).toContain('review');
    expect(idsFor('review')).toContain('review');
  });

  it('review guard holds for compound codes (suspareview/shockreview sozinhos)', () => {
    expect(idsFor('suspareview')).toContain('suspareview');
    expect(idsFor('suspareview')).not.toContain('review');
    expect(idsFor('shockreview')).not.toContain('review');
    expect(idsFor('reviewx')).not.toContain('review');
  });

  it('sorts activities across gears without mixing them', () => {
    const activities = [
      {
        id: 2,
        name: 'Ride 2',
        distance: 2000,
        moving_time: 200,
        type: 'Ride',
        start_date_local: '2026-01-02T00:00:00Z',
        gear_id: 'bike-2',
        private_note: '',
      },
      {
        id: 1,
        name: 'Ride 1',
        distance: 1000,
        moving_time: 100,
        type: 'Ride',
        start_date_local: '2026-01-01T00:00:00Z',
        gear_id: 'bike-1',
        private_note: '',
      },
    ] as any[];

    const result = createStatistics(activities as any, [
      { id: 'bike-1', name: 'Bike One' },
      { id: 'bike-2', name: 'Bike Two' },
    ] as any);

    expect(result.map((gear) => gear.id)).toEqual(['bike-1', 'bike-2']);
    expect(result[0]).toMatchObject({ count: 1, distance: 1000 });
    expect(result[1]).toMatchObject({ count: 1, distance: 2000 });
  });

  it('registers nothing when a * activity has no private note', () => {
    expect(idsFor(undefined as any)).toEqual([]);
  });
});

describe('statistics.mergeForRecompute (item 2 — gravação merge-safe)', () => {
  const activity = (id: number, overrides: Record<string, unknown> = {}) =>
    ({
      id,
      name: `a${id}`,
      distance: 0,
      moving_time: 0,
      type: 'Run',
      start_date_local: '2026-01-01T00:00:00Z',
      gear_id: 'g1',
      private_note: '',
      ...overrides,
    }) as any;

  it('incremental: adds delta-only, keeps base-only and dedupes by id', () => {
    const base = [activity(1, { private_note: 'webhook' }), activity(2)];
    const delta = [activity(3), activity(2, { name: 'novo' })];

    const merged = mergeForRecompute(base, delta, new Set<string>(['1', '2']), false);

    expect(merged.map((a) => a.id)).toEqual([3, 2, 1]);
    // base-only (1) preservado: escrita do webhook / dado fora da janela.
    expect(merged.find((a) => a.id === 1)?.private_note).toBe('webhook');
    // dedupe: id2 aparece uma vez só (antes, o concat duplicava).
    expect(merged.filter((a) => a.id === 2)).toHaveLength(1);
  });

  it('conflict: newest synced_at wins; unstamped legacy loses to any stamped copy', () => {
    const legacy = activity(1, { private_note: 'legada' }); // sem campo → 0
    const older = activity(1, { synced_at: 100, private_note: 'mais antiga' });
    const newer = activity(1, { synced_at: 200, private_note: 'mais nova' });

    // delta mais novo que a base → delta vence.
    expect(
      mergeForRecompute([older], [newer], new Set<string>(), true)[0]
        .private_note,
    ).toBe('mais nova');
    // base mais nova que o delta (webhook leu DEPOIS do fetch) → base vence:
    // é exatamente o cenário 14:00/14:01/14:02 do design.
    expect(
      mergeForRecompute([newer], [older], new Set<string>(), true)[0]
        .private_note,
    ).toBe('mais nova');
    // cópia legada sem carimbo perde para qualquer delta carimbado.
    expect(
      mergeForRecompute([legacy], [older], new Set<string>(), true)[0]
        .private_note,
    ).toBe('mais antiga');
    // sem carimbo dos dois (ou empate) → vence o delta (fonte do rebuild).
    expect(
      mergeForRecompute(
        [legacy],
        [activity(1, { private_note: 'delta' })],
        new Set<string>(),
        true,
      )[0].private_note,
    ).toBe('delta');
  });

  it('complete delta drops base-only (deleted in Strava / gear inativo)', () => {
    const base = [activity(1), activity(2)];
    const delta = [activity(2)];

    const merged = mergeForRecompute(base, delta, new Set<string>(['1', '2']), true);

    // Sem isto, a migração legada nunca terminaria (base-only sem
    // sport_type reacenderia o rebuild a cada poll).
    expect(merged.map((a) => a.id)).toEqual([2]);
  });

  it('does not resurrect an activity deleted during the window', () => {
    // id1 estava no snapshot inicial e no delta (fetch anterior ao delete),
    // mas sumiu da base (releitura pós-delete).
    const delta = [activity(1), activity(2)];

    const merged = mergeForRecompute([], delta, new Set<string>(['1']), false);

    expect(merged.map((a) => a.id)).toEqual([2]);
  });

  it('keeps a webhook write that landed during the fetch (no lost update)', () => {
    // base = releitura pós-webhook (nota nova); delta = fetch anterior
    // (nota antiga) — sem o merge, o write do recompute sobrescrevia.
    const base = [activity(1, { private_note: 'nota nova', synced_at: 300 })];
    const delta = [
      activity(1, { private_note: 'nota antiga', synced_at: 200 }),
    ];

    const merged = mergeForRecompute(base, delta, new Set<string>(['1']), false);

    expect(merged).toHaveLength(1);
    expect(merged[0].private_note).toBe('nota nova');
  });

  it('mixed formats: base number id × delta string id dedupes (Fase 4)', () => {
    // Cache legado grava `number`; a escrita nova grava `string` — o
    // MESMO id nos dois formatos tem de virar UMA entrada (Map<string>),
    // não duas. `Map<number>` perdia o match e duplicava.
    const base = [activity(1, { private_note: 'base' })];
    const delta = [{ ...activity(1, { private_note: 'delta' }), id: '1' }];

    const merged = mergeForRecompute(
      base,
      delta,
      new Set<string>(['1']),
      false,
    );

    expect(merged).toHaveLength(1);
    expect(merged[0].private_note).toBe('delta'); // synced_at empatou → delta
  });
});
