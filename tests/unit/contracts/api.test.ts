import { describe, expect, it } from 'vitest';
import {
  RemoteStorageKeySchema,
  SaveTokensRequestSchema,
} from '../../../src/contracts/api';

// Fronteira estrita do plano 64-bit (Fase 7): o cliente é nosso e faz
// deploy atômico — só envia a forma canônica string. O number legado de
// bundle antigo é rejeitado aqui; nada de `string | number` no contrato.
describe('SaveTokensRequestSchema (fronteira estrita, Fase 7)', () => {
  const basePayload = {
    refreshToken: 'refresh',
    accessToken: 'access',
    expiresAt: 9999999999,
  };

  it('rejeita athleteId number legado (fronteira estrita desde a Fase 7)', () => {
    expect(() =>
      SaveTokensRequestSchema.parse({
        ...basePayload,
        athleteId: 123,
      }),
    ).toThrow();
  });

  it('aceita athleteId string numérica (forma canônica D1)', () => {
    const parsed = SaveTokensRequestSchema.parse({
      ...basePayload,
      athleteId: '123',
    });
    expect(parsed.athleteId).toBe('123');
  });

  it('preserva o id exato acima de 2^53 na forma string', () => {
    const parsed = SaveTokensRequestSchema.parse({
      ...basePayload,
      athleteId: '9007199254740993',
    });
    expect(parsed.athleteId).toBe('9007199254740993');
  });

  it('rejeita athleteId não positivo, não inteiro ou não numérico', () => {
    for (const athleteId of [0, -5, 1.5, 'abc', '']) {
      const result = SaveTokensRequestSchema.safeParse({
        ...basePayload,
        athleteId,
      });
      expect(result.success, `athleteId=${String(athleteId)}`).toBe(false);
    }
  });
});

describe('RemoteStorageKeySchema (64-bit)', () => {
  it('aceita chaves com id acima de 2^53 (dígitos preservados)', () => {
    expect(
      RemoteStorageKeySchema.safeParse('strava:activities:9007199254740993')
        .success,
    ).toBe(true);
    expect(
      RemoteStorageKeySchema.safeParse('strava:statistics:9007199254740993')
        .success,
    ).toBe(true);
  });

  it('mantém o allowlist: só activities|statistics com id decimal positivo', () => {
    expect(RemoteStorageKeySchema.safeParse('strava:auth:123').success).toBe(
      false,
    );
    expect(
      RemoteStorageKeySchema.safeParse('strava:activities:abc').success,
    ).toBe(false);
    expect(RemoteStorageKeySchema.safeParse('strava:activities:0').success).toBe(
      false,
    );
  });
});
