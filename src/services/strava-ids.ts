/**
 * Identificadores Strava — normalização nas fronteiras (D1/D2/D3 do plano
 * 64-bit: docs/superpowers/plans/2026-11-30-strava-64bit-ids-plan.md).
 *
 * - A **forma string** (`object_id_str`/`owner_id_str` no webhook, `id_str`
 *   no REST) é a canônica: é a única que preserva ids acima de 2^53 — o
 *   `number` do JSON já chega arredondado no `JSON.parse`.
 * - Desde a **Fase 7** todo caminho interno (chaves, sessão, cache,
 *   contratos) é `StravaId` puro — o backfill converteu o dado legado e o
 *   aperto dos tipos fechou a transição.
 * - O `number` só é aceito nas **fronteiras**: o wire do Strava ainda manda
 *   `object_id`/`owner_id`/`id` como `number` (docs do webhook seguem
 *   documentando só "long integer" — rechecagem F7 em 01/12/2026) e a
 *   comparação com dado externo pode cruzar formatos. As funções deste
 *   módulo convertem na fronteira — o number nunca atravessa.
 *
 * Módulo puro e sem dependências de runtime: os testes de integração do
 * webhook exercitam estas funções de verdade (o `webhook-validation` é
 * mockado nesses testes, então os helpers moram aqui).
 */
import type { StravaWebhookEvent } from './webhook-validation';

/**
 * Identificador Strava canônico (D1): **string**. É o tipo de todo caminho
 * interno do projeto desde a Fase 7 do plano (backfill dos dados legados +
 * aperto dos tipos); a forma `number` só é aceita na fronteira de entrada
 * do Strava — ver `StravaIdInput`.
 */
export type StravaId = string;

/**
 * Forma aceita nas **fronteiras** (D6 — permanente no wire, não mais
 * transitória): o JSON do Strava ainda traz `object_id`/`owner_id`/`id`
 * como `number` e o dado externo pode chegar em qualquer forma. Inocuo
 * para as chaves Redis: o template `${...}` produz o mesmo texto para
 * `123` e `'123'` (ids ≤ 2^53). O interior do projeto é `StravaId` puro —
 * este tipo sobrevive onde o dado ENTRA, não onde ele circula.
 */
export type StravaIdInput = string | number;

type StravaIdLike = StravaIdInput | null | undefined;

/**
 * Compara dois ids Strava em qualquer forma — o `number` do wire do Strava
 * × a string canônica armazenada. Ids ausentes só são iguais a eles mesmos.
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
