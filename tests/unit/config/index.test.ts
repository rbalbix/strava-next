import { describe, expect, it } from 'vitest';
import { REDIS_KEYS, SESSION_MAX_AGE } from '../../../src/config/index';

describe('config SESSION_MAX_AGE', () => {
  it('evaluates exactly to 30 days in seconds', () => {
    expect(SESSION_MAX_AGE).toBe(2592000);
  });
});

describe('config REDIS_KEYS', () => {
  it('exports equipmentThresholds as a function that builds the correct Redis key', () => {
    expect(REDIS_KEYS.equipmentThresholds('123')).toBe(
      'strava:equipment-thresholds:123',
    );
  });

  it('exports unrecognizedCodes as a function that builds the correct Redis key', () => {
    expect(REDIS_KEYS.unrecognizedCodes('123')).toBe(
      'strava:unrecognized-codes:123',
    );
  });

  it('exports equipmentUsageAverages as a function that builds the correct Redis key', () => {
    expect(REDIS_KEYS.equipmentUsageAverages('123')).toBe(
      'strava:equipment-usage-averages:123',
    );
  });
});

// Invariante 64-bit do plano (Fase 2, mantida na Fase 7): a chave escrita
// com a forma string tem de bater com a legada escrita em number — o id
// decimal aparece SEM aspas e exatamente como `${...}` produzia antes da
// virada. O par number × string saiu de cena com o aperto dos tipos (a
// fronteira converte antes de chegar aqui); o que importa é que nenhum
// dado legado foi renomeado — ver backfill em scripts/backfill-activity-ids.mjs.
describe('config REDIS_KEYS — invariante 64-bit (Fase 2/7)', () => {
  const perAthleteKeys = [
    'auth',
    'activities',
    'statistics',
    'equipmentUsageAverages',
    'equipmentThresholds',
    'unrecognizedCodes',
    'athleteCache',
    'athleteStatsCache',
    'refreshLock',
    'activitiesLock',
    'statisticsLock',
  ] as const;

  it.each(perAthleteKeys)(
    '%s: id decimal string gera a chave legada, sem aspas nem encoding',
    (factory) => {
      expect(REDIS_KEYS[factory]('123')).toMatch(
        /^strava:(lock:)?[a-z-]+:123$/,
      );
    },
  );

  it.each(perAthleteKeys)(
    '%s: preserva o id exato acima de 2^53 na forma string',
    (factory) => {
      const key = REDIS_KEYS[factory]('9007199254740993');
      expect(key).toContain('9007199254740993');
      // O number equivalente já chega arredondado — não pode aparecer.
      expect(key).not.toContain('9007199254740992');
    },
  );
});
