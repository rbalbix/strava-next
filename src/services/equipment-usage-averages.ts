import { REDIS_KEYS } from '../config';
import type { BikeUsageAverages } from './usage-averages';
import type { StravaId } from './strava-ids';
import redis from './redis';

export type EquipmentUsageAveragesSnapshot = {
  lastUpdated: number;
  bikes: BikeUsageAverages[];
};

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
            isNullableFiniteNumber(equipment.averageMovingTime),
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
