import { describe, expect, it } from 'vitest';
import type { ActivityBase } from '../../src/services/activity';
import { buildUsageAverages } from '../../src/services/usage-averages';

describe('usage averages domain integration', () => {
  it('turns real activity records and a Portuguese maintenance note into averages', () => {
    const activities: ActivityBase[] = [
      {
        id: 'activity-1',
        name: 'Pedal de estrada',
        distance: 2_000,
        moving_time: 120,
        type: 'Ride',
        start_date_local: '2026-01-01T08:00:00Z',
        gear_id: 'bike-1',
        private_note: '',
      },
      {
        id: 'activity-2',
        name: '* manutenção',
        distance: 3_000,
        moving_time: 180,
        type: 'Ride',
        start_date_local: '2026-01-02T08:00:00Z',
        gear_id: 'bike-1',
        private_note: 'Substituí a CORRENTE',
      },
      {
        id: 'activity-3',
        name: 'Pedal de estrada',
        distance: 1_000,
        moving_time: 60,
        type: 'Ride',
        start_date_local: '2026-01-03T08:00:00Z',
        gear_id: 'bike-1',
        private_note: '',
      },
      {
        id: 'activity-4',
        name: '* manutenção',
        distance: 5_000,
        moving_time: 300,
        type: 'Ride',
        start_date_local: '2026-01-04T08:00:00Z',
        gear_id: 'bike-1',
        private_note: 'corrente nova',
      },
    ];

    expect(
      buildUsageAverages(activities, [{ id: 'bike-1', name: 'Bike One' }]),
    ).toEqual([
      {
        gearId: 'bike-1',
        gearName: 'Bike One',
        equipments: [
          {
            equipmentId: 'chain',
            averageDistance: 5_500,
            averageMovingTime: 330,
            lastRecordDate: '2026-01-04T08:00:00Z',
          },
        ],
      },
    ]);
  });
});
