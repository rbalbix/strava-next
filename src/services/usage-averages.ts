import type { ActivityBase } from './activity';
import { Equipments } from './equipment';
import { equipmentMatches, normalizeNote, tokenizeNote } from './noteCodes';

export type BikeReference = {
  id: string;
  name: string;
};

export type UsageAverage = {
  equipmentId: string;
  averageDistance: number | null;
  averageMovingTime: number | null;
  lastRecordDate: string;
};

export type BikeUsageAverages = {
  gearId: string;
  gearName: string;
  equipments: UsageAverage[];
};

type ActivityPrefix = {
  distance: number;
  movingTime: number;
};

type UsagePeriods = {
  distances: number[];
  movingTimes: number[];
  lastRecordDate: string;
};

const RELATED_EQUIPMENT_SUPPRESSIONS: ReadonlyArray<
  readonly [pairId: string, componentIds: readonly string[]]
> = [
  ['tubeless', ['tubes', 'fronttube', 'reartube']],
  ['brakes', ['frontbrake', 'rearbrake']],
  ['lights', ['frontlight', 'rearlight']],
  ['suspension', ['suspareview', 'suspakit']],
  ['newshock', ['shockreview', 'shockkit']],
];

const relatedEquipmentByPair = new Map(RELATED_EQUIPMENT_SUPPRESSIONS);

function equipmentEvents(activity: ActivityBase): Set<string> {
  if (!activity.name?.includes('*') || !activity.private_note) return new Set();

  const normalizedNote = normalizeNote(activity.private_note);
  const noteTokens = tokenizeNote(normalizedNote);
  return new Set(
    Object.values(Equipments)
      .filter((equipment) =>
        equipmentMatches(normalizedNote, noteTokens, equipment.id),
      )
      .map((equipment) => equipment.id),
  );
}

function visibleEquipmentEvents(activities: ActivityBase[]): {
  events: Set<string>[];
  latestPairIndexByComponent: Map<string, number>;
} {
  const events = activities.map(equipmentEvents);
  const latestPairIndexByComponent = new Map<string, number>();
  const suppressedForOlderActivities = new Set<string>();

  // Match createStatistics: scan newest first and apply a pair's suppression
  // only to related component records from older activities. Equipment order
  // within a single note also matters (for example, `tubes` precedes
  // `tubeless` in the catalog).
  for (
    let activityIndex = activities.length - 1;
    activityIndex >= 0;
    activityIndex--
  ) {
    const activityEvents = events[activityIndex];
    const visibleEvents = new Set<string>();

    for (const equipment of Object.values(Equipments)) {
      if (!activityEvents.has(equipment.id)) continue;
      if (!suppressedForOlderActivities.has(equipment.id)) {
        visibleEvents.add(equipment.id);
      }

      for (const componentId of relatedEquipmentByPair.get(equipment.id) ?? []) {
        suppressedForOlderActivities.add(componentId);
        if (!latestPairIndexByComponent.has(componentId)) {
          latestPairIndexByComponent.set(componentId, activityIndex);
        }
      }
    }

    events[activityIndex] = visibleEvents;
  }

  return { events, latestPairIndexByComponent };
}

function average(values: number[]): number | null {
  if (values.length < 2) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * Builds historical equipment usage averages without changing the activity
 * list. Distances and moving times remain in the units stored by Strava:
 * meters and seconds.
 */
export function buildUsageAverages(
  activities: ActivityBase[],
  bikes: BikeReference[],
): BikeUsageAverages[] {
  return bikes.map((bike) => {
    const bikeActivities = activities
      .filter((activity) => activity.gear_id === bike.id)
      .sort((a, b) => a.start_date_local.localeCompare(b.start_date_local));

    const usagePrefix: ActivityPrefix[] = [{ distance: 0, movingTime: 0 }];
    bikeActivities.forEach((activity) => {
      const previous = usagePrefix[usagePrefix.length - 1];
      usagePrefix.push({
        distance: previous.distance + activity.distance,
        movingTime: previous.movingTime + activity.moving_time,
      });
    });

    const previousEventIndex = new Map<string, number>();
    const periodsByEquipment = new Map<string, UsagePeriods>();
    const { events, latestPairIndexByComponent } =
      visibleEquipmentEvents(bikeActivities);

    events.forEach((activityEvents, activityIndex) => {
      const eventIndex = activityIndex + 1;
      for (const equipmentId of activityEvents) {
        const pairIndex = latestPairIndexByComponent.get(equipmentId);
        const pairBoundary =
          pairIndex !== undefined && pairIndex < activityIndex
            ? pairIndex + 1
            : 0;
        const intervalStart = Math.max(
          previousEventIndex.get(equipmentId) ?? 0,
          pairBoundary,
        );
        const intervalEnd = usagePrefix[eventIndex];
        const priorPrefix = usagePrefix[intervalStart];

        const periods = periodsByEquipment.get(equipmentId) ?? {
          distances: [],
          movingTimes: [],
          lastRecordDate: bikeActivities[activityIndex].start_date_local,
        };
        periods.distances.push(intervalEnd.distance - priorPrefix.distance);
        periods.movingTimes.push(
          intervalEnd.movingTime - priorPrefix.movingTime,
        );
        periods.lastRecordDate =
          bikeActivities[activityIndex].start_date_local;
        periodsByEquipment.set(equipmentId, periods);

        previousEventIndex.set(equipmentId, eventIndex);
      }
    });

    const equipments = Object.values(Equipments).flatMap((equipment) => {
      const periods = periodsByEquipment.get(equipment.id);
      if (!periods) return [];

      return [
        {
          equipmentId: equipment.id,
          averageDistance: average(periods.distances),
          averageMovingTime: average(periods.movingTimes),
          lastRecordDate: periods.lastRecordDate,
        },
      ];
    });

    return { gearId: bike.id, gearName: bike.name, equipments };
  });
}
