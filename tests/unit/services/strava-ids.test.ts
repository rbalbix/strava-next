import { describe, expect, it } from 'vitest';
import {
  sameStravaId,
  stravaIdOf,
  webhookObjectId,
  webhookOwnerId,
  webhookOwnerIdNumber,
} from '../../../src/services/strava-ids';

describe('sameStravaId', () => {
  it('compares number and string forms as the same id', () => {
    expect(sameStravaId(222, '222')).toBe(true);
    expect(sameStravaId('222', 222)).toBe(true);
    expect(sameStravaId(222, 223)).toBe(false);
    expect(sameStravaId('222', '223')).toBe(false);
  });

  it('keeps ids above 2^53 exact (no rounding through Number)', () => {
    expect(sameStravaId('9007199254740993', '9007199254740993')).toBe(true);
    // O mesmo valor em number já chega arredondado do JSON — não pode casar.
    expect(sameStravaId('9007199254740993', 9007199254740992)).toBe(false);
  });

  it('treats missing ids as equal only to themselves', () => {
    expect(sameStravaId(undefined, undefined)).toBe(true);
    expect(sameStravaId(null, 1)).toBe(false);
    expect(sameStravaId('1', undefined)).toBe(false);
  });
});

describe('webhookObjectId', () => {
  it('prefers object_id_str (exact) over the rounded number', () => {
    expect(
      webhookObjectId({
        object_id: 9007199254740992,
        object_id_str: '9007199254740993',
      }),
    ).toBe('9007199254740993');
  });

  it('falls back to String(object_id) when the string form is absent', () => {
    expect(webhookObjectId({ object_id: 21045467482 })).toBe('21045467482');
  });

  it('passes through when object_id is already a string', () => {
    expect(webhookObjectId({ object_id: '4321' })).toBe('4321');
  });
});

describe('webhookOwnerId', () => {
  it('prefers owner_id_str', () => {
    expect(
      webhookOwnerId({ owner_id: 69666780, owner_id_str: '69666780' }),
    ).toBe('69666780');
  });

  it('falls back to String(owner_id)', () => {
    expect(webhookOwnerId({ owner_id: 987 })).toBe('987');
  });
});

describe('webhookOwnerIdNumber', () => {
  it('returns a number owner_id as-is', () => {
    expect(webhookOwnerIdNumber({ owner_id: 987 })).toBe(987);
  });

  it('converts a numeric string owner_id', () => {
    expect(webhookOwnerIdNumber({ owner_id: '69666780' })).toBe(69666780);
  });

  it('rounds >2^53 exactly like the login writer does (JSON number)', () => {
    // OBSOLETO desde a Fase 3: o login passou a gravar `stravaIdOf`
    // (forma exata quando o REST traz `id_str`), então este helper
    // arredondado diverge do writer para ids > 2^53 — a assimetria é
    // resolvida na Fase 4 (leitor → `webhookOwnerId`) e a remoção do
    // helper fica para a Fase 6. Para ≤ 2^53 os textos são idênticos.
    expect(webhookOwnerIdNumber({ owner_id: '9007199254740993' })).toBe(
      9007199254740992,
    );
    expect(webhookOwnerIdNumber({ owner_id: '9007199254740993' })).toBe(
      Number('9007199254740993'),
    );
  });
});

describe('stravaIdOf (Fase 3 — id_str na ingestão)', () => {
  it('prefere o id_str exato mesmo quando o number está arredondado', () => {
    expect(
      stravaIdOf({ id: 9007199254740992, id_str: '9007199254740993' }),
    ).toBe('9007199254740993');
  });

  it('cai para String(id) quando a resposta não traz id_str', () => {
    expect(stravaIdOf({ id: 21045467482 })).toBe('21045467482');
  });

  it('trata id_str null/vazio como ausente', () => {
    expect(stravaIdOf({ id: 4242, id_str: null })).toBe('4242');
    expect(stravaIdOf({ id: 4242, id_str: '' })).toBe('4242');
  });
});
