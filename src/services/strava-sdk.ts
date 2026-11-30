import axios from 'axios';
import type { DetailedActivity, Strava } from 'strava';
import type { StravaIdInput } from './strava-ids';

export type ActivitySportType = string;

/**
 * Cast isolado (plano 64-bit): o SDK tipa os ids como `number`, mas os
 * interpola como texto nas URLs da API — passar a forma string exata
 * preserva ids acima de 2^53 (o `number` do JSON já chega arredondado).
 * É o **único** ponto do projeto com este cast.
 */
export function stravaApiId(id: StravaIdInput): number {
  return id as unknown as number;
}

/**
 * `GET /activities/:id` com o id exato: recebe a forma canônica string
 * (`id_str` quando presente — Fase 3 do plano 64-bit) e devolve o detalhe
 * tipado pelo SDK.
 */
export function getActivityByIdExact(
  strava: Strava,
  activityId: StravaIdInput,
): Promise<DetailedActivity> {
  return strava.activities.getActivityById({ id: stravaApiId(activityId) });
}

type ActivityTypeLike = {
  type?: unknown;
  sport_type?: unknown;
};

type ErrorResponseDataLike = {
  message?: unknown;
  errors?: unknown;
  error?: unknown;
};

type ErrorLike = {
  message?: unknown;
  status?: unknown;
  response?: {
    status?: unknown;
    data?: unknown;
  };
};

function readText(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : null;
}

function extractMessageFromErrorData(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const parsed = data as ErrorResponseDataLike;

  const message = readText(parsed.message);
  if (message) return message;

  const singleError = readText(parsed.error);
  if (singleError) return singleError;

  if (Array.isArray(parsed.errors)) {
    const combined = parsed.errors
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          const fromMessage = readText(
            (item as { message?: unknown; code?: unknown }).message,
          );
          if (fromMessage) return fromMessage;
          const fromCode = readText((item as { code?: unknown }).code);
          if (fromCode) return fromCode;
        }
        return '';
      })
      .filter(Boolean)
      .join('; ');
    if (combined.length > 0) return combined;
  }

  return null;
}

export function getActivitySportType(
  activity: ActivityTypeLike,
): ActivitySportType | null {
  const sportType = readText(activity.sport_type);
  if (sportType) return sportType;

  const legacyType = readText(activity.type);
  if (legacyType) return legacyType;

  return null;
}

export function getStravaErrorDetails(error: unknown): {
  status: number | null;
  message: string;
} {
  if (axios.isAxiosError(error)) {
    const status =
      typeof error.response?.status === 'number' ? error.response.status : null;
    const message =
      extractMessageFromErrorData(error.response?.data) ||
      readText(error.message) ||
      'Unknown Strava error';
    return { status, message };
  }

  if (error && typeof error === 'object') {
    const e = error as ErrorLike;
    const statusFromError = typeof e.status === 'number' ? e.status : null;
    const statusFromResponse =
      typeof e.response?.status === 'number' ? e.response.status : null;
    const status = statusFromError ?? statusFromResponse;
    const message =
      extractMessageFromErrorData(e.response?.data) ||
      readText(e.message) ||
      'Unknown Strava error';
    return { status, message };
  }

  return {
    status: null,
    message: error instanceof Error ? error.message : String(error),
  };
}
