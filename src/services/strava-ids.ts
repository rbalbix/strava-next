/**
 * Identificadores Strava — normalização nas fronteiras (D1/D2/D3 do plano
 * 64-bit: docs/superpowers/plans/2026-11-30-strava-64bit-ids-plan.md).
 *
 * - A **forma string** (`object_id_str`/`owner_id_str` no webhook, `id_str`
 *   no REST) é a canônica: é a única que preserva ids acima de 2^53 — o
 *   `number` do JSON já chega arredondado no `JSON.parse`.
 * - O **number** só entra onde o dado legado ainda é number (dado
 *   persistido antes da virada) — as fronteiras convertem na Fase 2 e, desde
 *   a Fase 3, o login grava o id exato via `stravaIdOf`.
 * - `sameStravaId` é o único jeito de comparar id com id durante a
 *   transição: misturar `number` e `string` quebra `===` e `Map<number>`
 *   (uma string nunca é `===` ao mesmo id em number).
 *
 * Módulo puro e sem dependências de runtime: os testes de integração do
 * webhook exercitam estas funções de verdade (o `webhook-validation` é
 * mockado nesses testes, então os helpers moram aqui).
 */
import type { StravaWebhookEvent } from './webhook-validation';

/**
 * Identificador Strava canônico (D1): **string**. Todo fronteira que lê ou
 * grava identidade converge para este tipo (Fase 2 do plano); o number só
 * sobrevive onde o dado legado ainda é number (chaves Redis escritas antes
 * da virada — ver `StravaIdInput`).
 */
export type StravaId = string;

/**
 * Forma transicional (D6): aceita o number legado enquanto escritor e
 * leitor não convertem juntos. Inocuo para as chaves Redis: o template
 * `${...}` produz o mesmo texto para `123` e `'123'` (ids ≤ 2^53), então
 * nenhum dado legado é renomeado — teste de equivalência obrigatório.
 */
export type StravaIdInput = string | number;

type StravaIdLike = StravaIdInput | null | undefined;

/**
 * Compara dois ids Strava em qualquer forma (number legado × string nova).
 * Ids ausentes só são iguais a eles mesmos.
 */
export function sameStravaId(a: StravaIdLike, b: StravaIdLike): boolean {
  if (a === null || a === undefined || b === null || b === undefined) {
    return a === b;
  }
  return String(a) === String(b);
}

type ObjectIdParts = Pick<StravaWebhookEvent, 'object_id' | 'object_id_str'>;

/**
 * Id exato do objeto do evento (string canônica): prefere `object_id_str`,
 * cai para `String(object_id)`.
 */
export function webhookObjectId(event: ObjectIdParts): string {
  if (event.object_id_str) return event.object_id_str;
  return String(event.object_id);
}

type OwnerIdParts = Pick<StravaWebhookEvent, 'owner_id' | 'owner_id_str'>;

/** Id do atleta em texto canônico (logs, chave de replay do webhook). */
export function webhookOwnerId(event: OwnerIdParts): string {
  if (event.owner_id_str) return event.owner_id_str;
  return String(event.owner_id);
}

/**
 * Id do atleta como `number` — o webhook (Fase 1) ainda deriva a identidade
 * por aqui para as chaves Redis/auth.
 *
 * **Assimetria latente (resolvida na Fase 4)**: desde a Fase 3 o login grava
 * a forma exata (`stravaIdOf`), então para ids > 2^53 este helper
 * arredondado não encontra a chave escrita pelo login. Para ids ≤ 2^53 —
 * todos os ids reais de hoje — os dois textos de chave são idênticos. A
 * Fase 4 converte o leitor para `webhookOwnerId`; a Fase 6 remove este
 * helper.
 */
export function webhookOwnerIdNumber(event: OwnerIdParts): number {
  const raw = event.owner_id;
  if (typeof raw === 'number') return raw;
  return Number(raw);
}

/**
 * Id canônico (string) de uma entidade Strava vinda do REST: prefere o
 * `id_str` exato (Strava desde 13/11/2026) e cai para `String(id)` — que
 * acima de 2^53 já chega arredondado do `JSON.parse` — quando o campo não
 * existe na resposta. D3 do plano 64-bit.
 */
export function stravaIdOf(entity: {
  id: StravaIdInput;
  id_str?: string | null;
}): StravaId {
  if (entity.id_str) return entity.id_str;
  return String(entity.id);
}
