import type { StravaIdInput } from '../services/strava-ids';

// URL pública canônica em produção: sem a env var as URLs da API seriam
// "undefined/api/..." silenciosamente (P3). É a mesma base usada pelo
// SeoHead para canonical/OG.
export const DEFAULT_APP_URL = 'https://gearlife.vercel.app';

const baseAppURL =
  process.env.NODE_ENV === 'production'
    ? process.env.NEXT_PUBLIC_APP_URL || DEFAULT_APP_URL
    : 'http://localhost:3000';

const baseStravaURL = 'https://www.strava.com';

// Configurações de Sessão
export const SESSION_MAX_AGE = 30 * 24 * 60 * 60; // 30 dias em segundos

// Configurações base da aplicação
export const APP_CONFIG = {
  // URL da aplicação
  appUrl: `${baseAppURL}`,

  // URLs da API Strava
  strava: {
    oauthStravaUrl: `${baseStravaURL}/oauth`,
  },
};

// Chaves por atleta aceitam a forma transitória `StravaIdInput` (D6): o
// template `${...}` é idêntico para `123` e `'123'` (ids ≤ 2^53), então a
// virada de tipo não renomeia nenhum dado legado — invariante testada em
// tests/unit/config/redis-keys.test.ts.
export const REDIS_KEYS = {
  auth: (athleteId: StravaIdInput) => `strava:auth:${athleteId}`,
  activities: (athleteId: StravaIdInput) => `strava:activities:${athleteId}`,
  statistics: (athleteId: StravaIdInput) => `strava:statistics:${athleteId}`,
  equipmentThresholds: (athleteId: StravaIdInput) =>
    `strava:equipment-thresholds:${athleteId}`,
  // D14: relatório de códigos não reconhecidos nas observações privadas.
  // Fora do allowlist do remoteStorage de propósito — é gravado lendo direto
  // com redis.set (molde de equipmentThresholds), nunca pela API remota.
  unrecognizedCodes: (athleteId: StravaIdInput) =>
    `strava:unrecognized-codes:${athleteId}`,
  // Cache baseline de 60s do atleta/estatísticas — enxuta as chamadas do
  // poll do dashboard (hoje `getAthlete` + `getAthleteStats` = 2 das ≥3
  // chamadas Strava por leitura). Ver src/services/athlete.ts.
  athleteCache: (athleteId: StravaIdInput) => `strava:athlete-cache:${athleteId}`,
  athleteStatsCache: (athleteId: StravaIdInput) =>
    `strava:athlete-stats-cache:${athleteId}`,
  // Lock key used to serialize token refresh per athlete
  refreshLock: (athleteId: StravaIdInput) => `strava:lock:refresh:${athleteId}`,
  // Lock curto de escrita da chave activities (merge-safe, design
  // 2026-11-18): serializa reler→fn→gravar por atleta para o recompute não
  // sobrescrever escrita do webhook do meio-tempo (lost update).
  activitiesLock: (athleteId: StravaIdInput) =>
    `strava:lock:activities:${athleteId}`,
  // Lock do voo de estatísticas (single-flight, design 2026-11-18): segura
  // o corpo inteiro do updateStatistics entre instâncias (NX PX 300s).
  statisticsLock: (athleteId: StravaIdInput) =>
    `strava:lock:statistics:${athleteId}`,
  // Sessão do aplicativo (D6/PR 2 do plano de usabilidade): recebe o **hash**
  // do token opaco do cookie `gl_session` e devolve o athleteId. O token em
  // claro nunca vira nome de chave. Ver src/server/session.ts.
  session: (hashedToken: string) => `strava:session:${hashedToken}`,
};

// URLs completas da nossa API
export const API_ROUTES = {
  remoteStorage: `${APP_CONFIG.appUrl}/api/remoteStorage`,
  stravaAuthTokens: `${APP_CONFIG.appUrl}/api/save-tokens`,
  emailUrl: `${APP_CONFIG.appUrl}/api/send-email`,
};

// Endpoints Strava
export const STRAVA_ENDPOINTS = {
  oauthToken: `${APP_CONFIG.strava.oauthStravaUrl}/token`,
  authorize: `${APP_CONFIG.strava.oauthStravaUrl}/authorize`,
};
