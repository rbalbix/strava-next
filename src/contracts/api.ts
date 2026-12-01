import { z } from 'zod';
import type { ActivityStats, DetailedAthlete } from 'strava';
import type { StravaId } from '../services/strava-ids';
import type { GearStats } from '../services/gear';

export type EquipmentThresholds = Record<
  string,
  Record<string, ThresholdEntry>
>;

export type EquipmentUsageAveragesResponse = {
  bikes: Array<{
    gearId: string;
    gearName: string;
    equipments: Array<{
      equipmentId: string;
      averageKm: number | null;
      averageHours: number | null;
      lastRecordDate: string;
    }>;
  }>;
};

const ApiErrorResponseSchema = z
  .object({
    error: z.string(),
  })
  .passthrough();

const SuccessResponseSchema = z
  .object({
    success: z.literal(true),
    message: z.string().optional(),
  })
  .passthrough();

const SaveTokensRequestSchema = z
  .object({
    // Fronteira estrita (Fase 7): o cliente é nosso e faz deploy atômico —
    // o fluxo de login manda a forma canônica string (`stravaIdOf`, Fase 3).
    // O number legado de bundle antigo é rejeitado aqui; o resto do caminho
    // (Redis/auth) só vê `StravaId`.
    athleteId: z.string().regex(/^\d+$/),
    refreshToken: z.string().min(1),
    accessToken: z.string().min(1),
    expiresAt: z.number().int().positive(),
    athleteInfo: z.unknown().optional(),
  })
  .strict();

const SendEmailRequestSchema = z
  .object({
    // Nomes de template — fonte única do contrato. `services/email-templates`
    // tipa o registro como `Record<SendEmailRequest['template'], ...>`, então
    // cadastrar um nome aqui sem definição lá (ou o contrário) quebra o
    // typecheck. HTML livre não é aceito: só o que o template renderiza
    // chega ao destinatário (VULN-009).
    template: z.enum(['webhook-error', 'contact']),
    // Params planos: escalares com teto de tamanho. Sem objetos aninhados,
    // o payload continua pequeno e o renderizador sabe o que esperar.
    params: z
      .record(
        z.string().min(1).max(64),
        z.union([z.string().max(8000), z.number(), z.boolean()]),
      )
      .optional(),
  })
  .strict();

const RemoteStorageKeySchema = z
  .string()
  .trim()
  .regex(/^strava:(activities|statistics):\d+$/)
  .refine((key) => {
    const athleteId = Number(key.split(':')[2]);
    return Number.isFinite(athleteId) && athleteId > 0;
  });

const RemoteStorageSetRequestSchema = z
  .object({
    key: RemoteStorageKeySchema,
    value: z.unknown(),
  })
  .strict();

type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;
type SuccessResponse = z.infer<typeof SuccessResponseSchema>;
type SaveTokensRequest = z.infer<typeof SaveTokensRequestSchema>;
type SendEmailRequest = z.infer<typeof SendEmailRequestSchema>;
type RemoteStorageSetRequest = z.infer<typeof RemoteStorageSetRequestSchema>;
type ThresholdUnit = 'km' | 'h';

type ThresholdEntry = {
  value: number;
  unit: ThresholdUnit;
};

type EquipmentThresholdsRequest = {
  gearId: string;
  equipmentId: string;
  thresholdKm: number;
  unit?: ThresholdUnit;
};

type EquipmentThresholdsResponse = {
  equipmentThresholds: EquipmentThresholds;
};
// D14: um código não reconhecido numa observação privada, já com o nome do
// gear anexado no servidor (só existe gear conhecido aqui).
type UnrecognizedCode = {
  // Fase 7 (plano 64-bit): string canônica de ponta a ponta — o backfill
  // converteu o relatório legado e o produtor grava `activity.id` já em
  // `StravaId`. Consumidores seguem usando `sameStravaId` por defesa.
  activityId: StravaId;
  gearName: string;
  startDate: string;
  word: string;
  suggestion: string;
};

// Apenas os campos que a UI consome (header, avatar e nome): o restante do
// DetailedAthlete — peso, email, clubes, bikes, shoes… — atravessava o
// payload de /api/app/dashboard sem leitura nenhuma (P2/A1).
type DashboardAthlete = Omit<
  Pick<DetailedAthlete, 'id' | 'profile' | 'firstname' | 'lastname' | 'city'>,
  'id'
> & {
  // Fase 5 (plano 64-bit): o id sai da sessão como string canônica exata.
  // `DetailedAthlete.id` (number do JSON) estaria arredondado > 2^53 — o
  // produtor grava `athleteId` da sessão, nunca o number do REST.
  id: StravaId;
};

type DashboardResponse = {
  athlete: DashboardAthlete;
  athleteStats: ActivityStats;
  hasGear: boolean;
  hasActivities: boolean;
  gearStats: GearStats[];
  equipmentThresholds?: EquipmentThresholds;
  // D14: ausente quando não há casos (ou quando a leitura best-effort falhou).
  unrecognizedCodes?: UnrecognizedCode[];
};

type LogoutResponse = SuccessResponse;

export {
  ApiErrorResponseSchema,
  RemoteStorageKeySchema,
  RemoteStorageSetRequestSchema,
  SaveTokensRequestSchema,
  SendEmailRequestSchema,
  SuccessResponseSchema,
};

export type {
  ApiErrorResponse,
  DashboardAthlete,
  DashboardResponse,
  EquipmentThresholdsRequest,
  EquipmentThresholdsResponse,
  LogoutResponse,
  RemoteStorageSetRequest,
  SaveTokensRequest,
  SendEmailRequest,
  SuccessResponse,
  ThresholdEntry,
  ThresholdUnit,
  UnrecognizedCode,
};
