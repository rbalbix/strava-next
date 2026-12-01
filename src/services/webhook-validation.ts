import { z } from 'zod';
import { getLogger } from './logger';

// Schemas for Strava webhook events
const AspectTypeSchema = z.enum(['create', 'update', 'delete']);
const ObjectTypeSchema = z.enum(['activity', 'athlete']);

const UpdatesSchema = z.record(z.string(), z.unknown()).optional();

// Id Strava em qualquer formato aceito — fronteira PERMANENTE do wire, não
// transitória (rechecagem F7 em 01/12/2026: os docs do webhook ainda
// documentam só `long integer` e nem citam `object_id_str`/`owner_id_str`,
// embora o payload já os traga desde 27/11/2026). Aceitar os dois formatos
// (inclusive o number virar string no futuro) é o que impede que uma
// mudança de formato repita o incidente de 400 de 27/11.
const WebhookIdSchema = z.union([
  z.number().int().positive(),
  z.string().regex(/^\d+$/, 'must be a numeric string'),
]);

// Chaves conhecidas do evento — usadas para logar campos desconhecidos que
// o Strava venha a adicionar (tolerância D5: nunca rejeitar por campo novo).
const KNOWN_EVENT_KEYS: ReadonlySet<string> = new Set([
  'aspect_type',
  'event_time',
  'object_id',
  'object_id_str',
  'object_type',
  'owner_id',
  'owner_id_str',
  'subscription_id',
  'updates',
]);

export const StravaWebhookEventSchema = z
  // looseObject (D5): campos desconhecidos passam em vez de derrubar o
  // evento com 400 — o incidente de 27/11/2026 (`object_id_str`/
  // `owner_id_str` novos no payload) aconteceu exatamente por `.strict()`.
  .looseObject({
    aspect_type: AspectTypeSchema,
    event_time: z.number().int().positive(),
    object_id: WebhookIdSchema,
    object_id_str: z.string().regex(/^\d+$/).optional(),
    object_type: ObjectTypeSchema,
    owner_id: WebhookIdSchema,
    owner_id_str: z.string().regex(/^\d+$/).optional(),
    subscription_id: z.number().int().positive(),
    updates: UpdatesSchema,
  })
  .refine((event) => {
    // Reject events older than 1 hour
    const eventTimeMs = event.event_time * 1000;
    const nowMs = Date.now();
    const maxAgeMs = 60 * 60 * 1000; // 1 hour
    return nowMs - eventTimeMs <= maxAgeMs;
  }, {
    message: 'event_time is older than 1 hour',
    path: ['event_time'],
  });

export type StravaWebhookEvent = z.infer<typeof StravaWebhookEventSchema>;

export function validateWebhookEvent(payload: unknown): { success: true; data: StravaWebhookEvent } | { success: false; error: string } {
  const log = getLogger();
  try {
    const validated = StravaWebhookEventSchema.parse(payload);
    // Tolerância com visibilidade (D5): campo novo do Strava passa, mas fica
    // registrado — o log é a pista de que o payload evoluiu.
    if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
      const unknownKeys = Object.keys(
        payload as Record<string, unknown>,
      ).filter((key) => !KNOWN_EVENT_KEYS.has(key));
      if (unknownKeys.length > 0) {
        log.warn(
          { unknownKeys },
          'Webhook payload contains unknown fields (tolerated)',
        );
      }
    }
    return { success: true, data: validated };
  } catch (e) {
    if (e instanceof z.ZodError) {
      const details = e.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
      const msg = `Webhook validation failed: ${details}`;
      const payloadMeta =
        payload && typeof payload === 'object'
          ? { keys: Object.keys(payload as Record<string, unknown>) }
          : { payloadType: typeof payload };
      log.warn({ issues: e.issues, payloadMeta }, msg);
      return { success: false, error: msg };
    }
    const payloadMeta =
      payload && typeof payload === 'object'
        ? { keys: Object.keys(payload as Record<string, unknown>) }
        : { payloadType: typeof payload };
    log.error({ err: e, payloadMeta }, 'Unknown error validating webhook payload');
    return { success: false, error: 'Unknown validation error' };
  }
}
