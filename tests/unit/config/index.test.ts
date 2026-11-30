import { describe, expect, it } from 'vitest';
import { REDIS_KEYS, SESSION_MAX_AGE } from '../../../src/config/index';

describe('config SESSION_MAX_AGE', () => {
  it('evaluates exactly to 30 days in seconds', () => {
    expect(SESSION_MAX_AGE).toBe(2592000);
  });
});

describe('config REDIS_KEYS', () => {
  it('exports equipmentThresholds as a function that builds the correct Redis key', () => {
    expect(REDIS_KEYS.equipmentThresholds(123)).toBe(
      'strava:equipment-thresholds:123',
    );
  });

  it('exports unrecognizedCodes as a function that builds the correct Redis key', () => {
    expect(REDIS_KEYS.unrecognizedCodes(123)).toBe(
      'strava:unrecognized-codes:123',
    );
  });
});

// Critério de aceite da Fase 2 do plano 64-bit
// (docs/superpowers/plans/2026-11-30-strava-64bit-ids-plan.md): a virada
// `number → StravaIdInput` não pode renomear nenhum dado legado.
describe('config REDIS_KEYS — invariante 64-bit (Fase 2)', () => {
  const perAthleteKeys = [
    'auth',
    'activities',
    'statistics',
    'equipmentThresholds',
    'unrecognizedCodes',
    'athleteCache',
    'athleteStatsCache',
    'refreshLock',
    'activitiesLock',
    'statisticsLock',
  ] as const;

  it.each(perAthleteKeys)(
    '%s: string e number produzem a mesma chave (ids ≤ 2^53)',
    (factory) => {
      expect(REDIS_KEYS[factory]('123')).toBe(REDIS_KEYS[factory](123));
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
