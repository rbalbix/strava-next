import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../src/services/redis', () => ({
  default: {
    get: vi.fn(),
    set: vi.fn(),
  },
}));

vi.mock('../../../src/services/activity', () => ({
  athleteStillExists: vi.fn(),
}));

import redis from '../../../src/services/redis';
import { athleteStillExists } from '../../../src/services/activity';
import {
  getFreshEquipmentUsageAverages,
  rebuildEquipmentUsageAverages,
  saveEquipmentUsageAverages,
  toEquipmentUsageAveragesResponse,
} from '../../../src/services/equipment-usage-averages';
import type { EquipmentUsageAveragesSnapshot } from '../../../src/services/equipment-usage-averages';

const snapshot: EquipmentUsageAveragesSnapshot = {
  lastUpdated: 1_700_000_000,
  bikes: [
    {
      gearId: 'bike-1',
      gearName: 'Bike One',
      equipments: [
        {
          equipmentId: 'chain',
          averageDistance: 20_000,
          averageMovingTime: 1_000,
          lastRecordDate: '2026-01-02',
        },
        {
          equipmentId: 'lub',
          averageDistance: null,
          averageMovingTime: null,
          lastRecordDate: '2026-01-03',
        },
      ],
    },
  ],
};

describe('equipment usage averages persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(athleteStillExists).mockResolvedValue(true);
  });

  it('loads a summary only when its history version matches', async () => {
    vi.mocked(redis.get).mockResolvedValueOnce(snapshot as never);

    await expect(
      getFreshEquipmentUsageAverages('9007199254740993', snapshot.lastUpdated),
    ).resolves.toEqual(snapshot);
    expect(redis.get).toHaveBeenCalledWith(
      'strava:equipment-usage-averages:9007199254740993',
    );
  });

  it('returns null when the key is missing, stale, or malformed', async () => {
    vi.mocked(redis.get).mockResolvedValueOnce(null as never);
    await expect(
      getFreshEquipmentUsageAverages('123', snapshot.lastUpdated),
    ).resolves.toBeNull();

    vi.mocked(redis.get).mockResolvedValueOnce({
      ...snapshot,
      lastUpdated: snapshot.lastUpdated - 1,
    } as never);
    await expect(
      getFreshEquipmentUsageAverages('123', snapshot.lastUpdated),
    ).resolves.toBeNull();

    vi.mocked(redis.get).mockResolvedValueOnce({
      ...snapshot,
      bikes: [{ gearId: 'bike-1', gearName: 'Bike One', equipments: 'invalid' }],
    } as never);
    await expect(
      getFreshEquipmentUsageAverages('123', snapshot.lastUpdated),
    ).resolves.toBeNull();
  });

  it('saves the exact snapshot under the athlete-specific key', async () => {
    vi.mocked(redis.set).mockResolvedValue('OK' as never);

    await saveEquipmentUsageAverages('9007199254740993', snapshot);

    expect(redis.set).toHaveBeenCalledWith(
      'strava:equipment-usage-averages:9007199254740993',
      snapshot,
    );
  });

  it('converts stored metres and seconds into km and hours, preserving blanks', () => {
    expect(toEquipmentUsageAveragesResponse(snapshot)).toEqual({
      bikes: [
        {
          gearId: 'bike-1',
          gearName: 'Bike One',
          equipments: [
            {
              equipmentId: 'chain',
              averageKm: 20,
              averageHours: 1000 / 3600,
              lastRecordDate: '2026-01-02',
            },
            {
              equipmentId: 'lub',
              averageKm: null,
              averageHours: null,
              lastRecordDate: '2026-01-03',
            },
          ],
        },
      ],
    });
  });

  it('propagates Redis read and write failures', async () => {
    vi.mocked(redis.get).mockRejectedValueOnce(new Error('redis read failed'));
    await expect(
      getFreshEquipmentUsageAverages('123', snapshot.lastUpdated),
    ).rejects.toThrow('redis read failed');

    vi.mocked(redis.set).mockRejectedValueOnce(new Error('redis write failed'));
    await expect(saveEquipmentUsageAverages('123', snapshot)).rejects.toThrow(
      'redis write failed',
    );
  });

  it('rebuilds from one activity-history version and saves only bike summaries', async () => {
    vi.mocked(redis.get)
      .mockResolvedValueOnce({
        lastUpdated: 1_700_000_001,
        activities: [
          {
            id: 'a1',
            name: 'Pedal',
            distance: 10_000,
            moving_time: 1_000,
            type: 'Ride',
            start_date_local: '2026-01-01',
            gear_id: 'bike-1',
            private_note: '',
          },
          {
            id: 'a2',
            name: '* manutenção',
            distance: 30_000,
            moving_time: 3_000,
            type: 'Ride',
            start_date_local: '2026-01-02',
            gear_id: 'bike-1',
            private_note: 'corrente',
          },
          {
            id: 'a3',
            name: 'Pedal',
            distance: 20_000,
            moving_time: 2_000,
            type: 'Ride',
            start_date_local: '2026-01-03',
            gear_id: 'bike-1',
            private_note: '',
          },
          {
            id: 'a4',
            name: '* manutenção',
            distance: 40_000,
            moving_time: 4_000,
            type: 'Ride',
            start_date_local: '2026-01-04',
            gear_id: 'bike-1',
            private_note: 'corrente',
          },
        ],
      } as never);
    vi.mocked(redis.set).mockResolvedValue('OK' as never);

    const result = await rebuildEquipmentUsageAverages('123', [
      { id: 'bike-1', name: 'Bike One' },
    ]);

    expect(result).toEqual({
      lastUpdated: 1_700_000_001,
      bikes: [
        {
          gearId: 'bike-1',
          gearName: 'Bike One',
          equipments: [
            {
              equipmentId: 'chain',
              averageDistance: 50_000,
              averageMovingTime: 5_000,
              lastRecordDate: '2026-01-04',
            },
          ],
        },
      ],
    });
    expect(redis.get).toHaveBeenNthCalledWith(1, 'strava:activities:123');
    expect(redis.set).toHaveBeenCalledWith(
      'strava:equipment-usage-averages:123',
      result,
    );
  });

  it('does not save averages if history is missing or athlete was deleted', async () => {
    vi.mocked(redis.get).mockResolvedValueOnce(null as never);
    await expect(
      rebuildEquipmentUsageAverages('123', [{ id: 'bike-1', name: 'Bike One' }]),
    ).resolves.toBeNull();
    expect(athleteStillExists).not.toHaveBeenCalled();

    vi.mocked(redis.get)
      .mockResolvedValueOnce({ lastUpdated: 1, activities: [] } as never)
      .mockResolvedValueOnce(null as never);
    vi.mocked(athleteStillExists).mockResolvedValueOnce(false);

    await expect(
      rebuildEquipmentUsageAverages('123', [{ id: 'bike-1', name: 'Bike One' }]),
    ).resolves.toBeNull();
    expect(athleteStillExists).toHaveBeenCalledWith('123');
    expect(redis.set).not.toHaveBeenCalled();
  });
});
