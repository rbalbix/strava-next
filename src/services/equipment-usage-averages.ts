import { REDIS_KEYS } from '../config';
import type { EquipmentUsageAveragesResponse } from '../contracts/api';
import type { ActivityBase } from './activity';
import { athleteStillExists } from './activity';
import { getLogger } from './logger';
import type { BikeUsageAverages } from './usage-averages';
import {
  buildUsageAverages,
  type BikeReference,
} from './usage-averages';
import type { StravaId } from './strava-ids';
import redis from './redis';

export type EquipmentUsageAveragesSnapshot = {
  lastUpdated: number;
  bikes: BikeUsageAverages[];
};

/** Converts stored metres/seconds into the minimal public km/hour response. */
export function toEquipmentUsageAveragesResponse(
  snapshot: EquipmentUsageAveragesSnapshot,
): EquipmentUsageAveragesResponse {
  return {
    bikes: snapshot.bikes.map((bike) => ({
      gearId: bike.gearId,
      gearName: bike.gearName,
      equipments: bike.equipments.map((equipment) => ({
        equipmentId: equipment.equipmentId,
        averageKm:
          equipment.averageDistance === null
            ? null
            : equipment.averageDistance / 1000,
        averageHours:
          equipment.averageMovingTime === null
            ? null
            : equipment.averageMovingTime / 3600,
        lastRecordDate: equipment.lastRecordDate,
      })),
    })),
  };
}

type StoredActivityHistory = {
  lastUpdated: number;
  activities: ActivityBase[];
};

function isStoredActivityHistory(
  value: unknown,
): value is StoredActivityHistory {
  if (!value || typeof value !== 'object') return false;

  const history = value as Partial<StoredActivityHistory>;
  return (
    isFiniteNumber(history.lastUpdated) && Array.isArray(history.activities)
  );
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNullableFiniteNumber(value: unknown): value is number | null {
  return value === null || isFiniteNumber(value);
}

function isEquipmentUsageAveragesSnapshot(
  value: unknown,
): value is EquipmentUsageAveragesSnapshot {
  if (!value || typeof value !== 'object') return false;

  const snapshot = value as Partial<EquipmentUsageAveragesSnapshot>;
  return (
    isFiniteNumber(snapshot.lastUpdated) &&
    Array.isArray(snapshot.bikes) &&
    snapshot.bikes.every(
      (bike) =>
        Boolean(bike) &&
        typeof bike.gearId === 'string' &&
        typeof bike.gearName === 'string' &&
        Array.isArray(bike.equipments) &&
        bike.equipments.every(
          (equipment) =>
            Boolean(equipment) &&
            typeof equipment.equipmentId === 'string' &&
            isNullableFiniteNumber(equipment.averageDistance) &&
            isNullableFiniteNumber(equipment.averageMovingTime) &&
            typeof equipment.lastRecordDate === 'string',
        ),
    )
  );
}

/**
 * Returns the summary only when its source activity history is still current.
 * A missing, stale, or malformed cache returns null; Redis failures propagate.
 */
export async function getFreshEquipmentUsageAverages(
  athleteId: StravaId,
  sourceLastUpdated: number,
): Promise<EquipmentUsageAveragesSnapshot | null> {
  const stored = await redis.get<unknown>(
    REDIS_KEYS.equipmentUsageAverages(athleteId),
  );

  if (
    !isEquipmentUsageAveragesSnapshot(stored) ||
    stored.lastUpdated !== sourceLastUpdated
  ) {
    return null;
  }

  return stored;
}

/** Writes a validated-in-process summary to its server-only Redis key. */
export async function saveEquipmentUsageAverages(
  athleteId: StravaId,
  snapshot: EquipmentUsageAveragesSnapshot,
): Promise<void> {
  await redis.set(REDIS_KEYS.equipmentUsageAverages(athleteId), snapshot);
}

/** Rebuilds and persists averages from one versioned activity-history read. */
export async function rebuildEquipmentUsageAverages(
  athleteId: StravaId,
  bikes: BikeReference[],
): Promise<EquipmentUsageAveragesSnapshot | null> {
  const startedAt = Date.now();
  const history = await redis.get<unknown>(REDIS_KEYS.activities(athleteId));
  if (!isStoredActivityHistory(history)) return null;

  const snapshot: EquipmentUsageAveragesSnapshot = {
    lastUpdated: history.lastUpdated,
    bikes: buildUsageAverages(history.activities, bikes),
  };

  if (!(await athleteStillExists(athleteId))) {
    getLogger().info(
      { athleteId },
      'Equipment usage averages rebuild skipped — athlete no longer exists',
    );
    return null;
  }

  await saveEquipmentUsageAverages(athleteId, snapshot);
  getLogger().info(
    {
      athleteId,
      activitiesCount: history.activities.length,
      bikesCount: bikes.length,
      durationMs: Date.now() - startedAt,
    },
    'Equipment usage averages rebuilt from activity history',
  );
  return snapshot;
}
