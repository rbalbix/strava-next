import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../src/services/redis', () => ({
  default: {
    get: vi.fn(),
    set: vi.fn(),
  },
}));

import redis from '../../../src/services/redis';
import {
  getFreshEquipmentUsageAverages,
  saveEquipmentUsageAverages,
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
        },
        {
          equipmentId: 'lub',
          averageDistance: null,
          averageMovingTime: null,
        },
      ],
    },
  ],
};

describe('equipment usage averages persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
});
