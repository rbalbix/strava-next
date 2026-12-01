import { describe, expect, it } from 'vitest';
import type { ActivityBase } from '../../../src/services/activity';
import { buildUsageAverages } from '../../../src/services/usage-averages';

function activity(
  id: string,
  gearId: string,
  date: string,
  distance: number,
  movingTime: number,
  note = '',
): ActivityBase {
  return {
    id,
    name: note ? '* manutenção' : 'Pedal',
    distance,
    moving_time: movingTime,
    type: 'Ride',
    start_date_local: date,
    gear_id: gearId,
    private_note: note,
  };
}

describe('buildUsageAverages', () => {
  it('calcula a média aritmética dos períodos encerrados em metros e segundos', () => {
    const result = buildUsageAverages(
      [
        activity('a1', 'bike-1', '2026-01-01', 10_000, 1_000),
        activity('a2', 'bike-1', '2026-01-02', 20_000, 2_000, 'corrente'),
        activity('a3', 'bike-1', '2026-01-03', 30_000, 3_000),
        activity('a4', 'bike-1', '2026-01-04', 50_000, 5_000, 'corrente'),
      ],
      [{ id: 'bike-1', name: 'Bike One' }],
    );

    expect(result[0].equipments).toEqual([
      {
        equipmentId: 'chain',
        averageDistance: 55_000,
        averageMovingTime: 5_500,
        lastRecordDate: '2026-01-04',
      },
    ]);
  });

  it('começa no histórico disponível, inclui a atividade marcada e ignora o período atual', () => {
    const result = buildUsageAverages(
      [
        activity('a1', 'bike-1', '2026-01-02', 1_000, 100),
        activity('a2', 'bike-1', '2026-01-01', 500, 50),
        activity('a3', 'bike-1', '2026-01-03', 2_500, 250, 'corrente'),
        activity('a4', 'bike-1', '2026-01-04', 90_000, 9_000),
        activity('a5', 'bike-1', '2026-01-05', 1_500, 150, 'corrente'),
        activity('a6', 'bike-1', '2026-01-06', 70_000, 7_000),
      ],
      [{ id: 'bike-1', name: 'Bike One' }],
    );

    expect(result[0].equipments[0]).toEqual({
      equipmentId: 'chain',
      averageDistance: 47_750,
      averageMovingTime: 4_775,
      lastRecordDate: '2026-01-05',
    });
  });

  it('deixa as duas médias indisponíveis quando existe apenas um registro', () => {
    const result = buildUsageAverages(
      [activity('a1', 'bike-1', '2026-01-01', 2_000, 200, 'corrente')],
      [{ id: 'bike-1', name: 'Bike One' }],
    );

    expect(result[0].equipments[0]).toEqual({
      equipmentId: 'chain',
      averageDistance: null,
      averageMovingTime: null,
      lastRecordDate: '2026-01-01',
    });
  });

  it('mantém bicicletas e equipamentos isolados e inclui bicicletas sem registros', () => {
    const result = buildUsageAverages(
      [
        activity('a1', 'bike-1', '2026-01-01', 1_000, 100, 'corrente'),
        activity('a2', 'bike-1', '2026-01-02', 3_000, 300, 'corrente lub'),
        activity('a3', 'bike-2', '2026-01-01', 8_000, 800, 'lub'),
        activity('a4', 'bike-2', '2026-01-02', 12_000, 1_200, 'lub'),
      ],
      [
        { id: 'bike-1', name: 'Bike One' },
        { id: 'bike-2', name: 'Bike Two' },
        { id: 'bike-3', name: 'Bike Three' },
      ],
    );

    expect(result).toEqual([
      {
        gearId: 'bike-1',
        gearName: 'Bike One',
        equipments: [
          {
            equipmentId: 'lub',
            averageDistance: null,
            averageMovingTime: null,
            lastRecordDate: '2026-01-02',
          },
          {
            equipmentId: 'chain',
            averageDistance: 2_000,
            averageMovingTime: 200,
            lastRecordDate: '2026-01-02',
          },
        ],
      },
      {
        gearId: 'bike-2',
        gearName: 'Bike Two',
        equipments: [
          {
            equipmentId: 'lub',
            averageDistance: 10_000,
            averageMovingTime: 1_000,
            lastRecordDate: '2026-01-02',
          },
        ],
      },
      { gearId: 'bike-3', gearName: 'Bike Three', equipments: [] },
    ]);
  });

  it('aplica a ordem existente ao registrar um par e seus componentes na mesma atividade', () => {
    const result = buildUsageAverages(
      [
        activity('a1', 'bike-1', '2026-01-01', 1_000, 100, 'brakes frontbrake'),
        activity('a2', 'bike-1', '2026-01-02', 1_000, 100, 'brakes frontbrake'),
      ],
      [{ id: 'bike-1', name: 'Bike One' }],
    );

    expect(result[0].equipments.map(({ equipmentId }) => equipmentId)).toEqual([
      'brakes',
    ]);
  });

  it('um registro recente em par oculta as marcações antigas do componente individual', () => {
    const result = buildUsageAverages(
      [
        activity('a1', 'bike-1', '2026-01-01', 1_000, 100, 'frontbrake'),
        activity('a2', 'bike-1', '2026-01-02', 2_000, 200, 'frontbrake'),
        activity('a3', 'bike-1', '2026-01-03', 3_000, 300, 'brakes'),
      ],
      [{ id: 'bike-1', name: 'Bike One' }],
    );

    expect(result[0].equipments).toEqual([
      {
        equipmentId: 'brakes',
        averageDistance: null,
        averageMovingTime: null,
        lastRecordDate: '2026-01-03',
      },
    ]);
  });

  it('inicia a média de um componente individual após a substituição em par', () => {
    const result = buildUsageAverages(
      [
        activity('a1', 'bike-1', '2026-01-01', 10_000, 1_000),
        activity('a2', 'bike-1', '2026-01-02', 15_000, 1_500, 'brakes'),
        activity('a3', 'bike-1', '2026-01-03', 20_000, 2_000),
        activity('a4', 'bike-1', '2026-01-04', 30_000, 3_000, 'frontbrake'),
        activity('a5', 'bike-1', '2026-01-05', 40_000, 4_000),
        activity('a6', 'bike-1', '2026-01-06', 50_000, 5_000, 'frontbrake'),
      ],
      [{ id: 'bike-1', name: 'Bike One' }],
    );

    expect(result[0].equipments).toEqual([
      {
        equipmentId: 'brakes',
        averageDistance: null,
        averageMovingTime: null,
        lastRecordDate: '2026-01-02',
      },
      {
        equipmentId: 'frontbrake',
        averageDistance: 70_000,
        averageMovingTime: 7_000,
        lastRecordDate: '2026-01-06',
      },
    ]);
  });

  it('preserva a prioridade de catálogo para `tubes` e `tubeless` na mesma nota', () => {
    const result = buildUsageAverages(
      [
        activity(
          'a1',
          'bike-1',
          '2026-01-01',
          1_000,
          100,
          'tubeless tubes fronttube reartube',
        ),
      ],
      [{ id: 'bike-1', name: 'Bike One' }],
    );

    expect(result[0].equipments.map(({ equipmentId }) => equipmentId)).toEqual([
      'tubes',
      'tubeless',
    ]);
  });

  it('não altera nem ordena a lista de atividades recebida', () => {
    const activities = [
      activity('a2', 'bike-1', '2026-01-02', 2_000, 200, 'corrente'),
      activity('a1', 'bike-1', '2026-01-01', 1_000, 100),
    ];
    const original = structuredClone(activities);

    buildUsageAverages(activities, [{ id: 'bike-1', name: 'Bike One' }]);

    expect(activities).toEqual(original);
  });
});
