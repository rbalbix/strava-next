import type { ActivityBase } from './activity';
import { apiRemoteStorage } from './api';
import { GearStats } from './gear';
import { getLogger } from './logger';
import { getActivitySportType } from './strava-sdk';
import { sameStravaId, stravaIdOf, type StravaIdInput } from './strava-ids';
import { getUnixTime } from 'date-fns';

export interface RemoteStorageResponse {
  success: boolean;
  data?: unknown;
  error?: string;
  timestamp: Date;
}

async function saveRemote(
  key: string,
  value: unknown,
): Promise<RemoteStorageResponse> {
  try {
    // Validação de entrada
    if (!key?.trim() || value === undefined || value === null) {
      throw new Error('Dados inválidos: key e value são obrigatórios');
    }

    // Chamada à API com timeout
    const response = await Promise.race([
      apiRemoteStorage.post<RemoteStorageResponse>('/', { key, value }),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error('Timeout ao salvar dados remotos')),
          10000,
        ),
      ),
    ]);

    // Verifica se a resposta é bem-sucedida
    if (response.status >= 200 && response.status < 300) {
      getLogger().info({ key }, 'Remote data saved successfully');
      return {
        success: true,
        data: value,
        timestamp: new Date(),
      };
    }

    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  } catch (error) {
    getLogger().error({ err: error, key }, 'Error saving remote data');

    return {
      success: false,
      error: error instanceof Error ? error.message : 'Erro desconhecido',
      timestamp: new Date(),
    };
  }
}

function updateActivityInArray(
  // Fronteira de entrada (D6): o chamador pode ter a resposta REST em mão
  // (webhook detalhe) — `id` ali é `number` do JSON e `id_str` traz o id
  // exato. `ActivityBase.id` sozinho não tem de onde saber, e o número
  // nunca atravessa: `stravaIdOf` normaliza na leitura.
  updatedActivity: Omit<Partial<ActivityBase>, 'id'> & {
    id?: StravaIdInput;
    id_str?: string;
  },
  activities: ActivityBase[],
): ActivityBase[] {
  // Id canônico string na fronteira de escrita (Fase 4 → 7): `stravaIdOf`
  // normaliza o `number` do wire REST/webhook e a comparação segue por
  // `sameStravaId` — o único jeito de casar formatos distintos sem
  // duplicar em vez de atualizar.
  const incomingId = stravaIdOf({
    id: updatedActivity.id ?? 0,
    id_str: updatedActivity.id_str,
  });
  const exists = activities.find((a) => sameStravaId(a.id, incomingId));
  const parsed = safeActivityParse({ ...updatedActivity, id: incomingId });
  if (exists) {
    return activities.map((activity) =>
      sameStravaId(activity.id, incomingId)
        ? { ...activity, ...parsed }
        : activity,
    );
  }

  return [parsed, ...activities];
}

/**
 * Merge two activity arrays and deduplicate by id.
 * Preference is given to the activity with the newest `start_date_local`.
 */
function mergeActivities(
  incoming: ActivityBase[],
  existing: ActivityBase[],
): ActivityBase[] {
  // Timestamp pré-computado por atividade (P4): antes cada comparação do
  // sort construía dois `new Date` — O(n log n) parses contra O(n) aqui.
  // Chave `String(id)`: texto estável para qualquer formato que o dado
  // externo traga — o mesmo id virar duas entradas em vez de deduplicar.
  const map = new Map<string, { activity: ActivityBase; start: number }>();

  const add = (a: ActivityBase) => {
    const start = new Date(a.start_date_local).getTime();
    const key = String(a.id);
    const current = map.get(key);
    if (!current) {
      map.set(key, { activity: a, start });
      return;
    }
    // prefer the one with later start_date_local
    if (start >= current.start) map.set(key, { activity: a, start });
  };

  // add existing first, then incoming (incoming may override)
  existing.forEach(add);
  incoming.forEach(add);

  return Array.from(map.values())
    .sort((a, b) => b.start - a.start)
    .map((entry) => entry.activity);
}

function safeActivityParse(data: Partial<ActivityBase>): ActivityBase {
  const sportType = getActivitySportType(data);
  return {
    // Sentinel "sem id" em texto (pós-Fase 7): o id é `StravaId` — `'0'`
    // mantém o sentido do antigo `0` sem misturar tipos.
    id: data.id ?? '0',
    name: data.name ?? '',
    distance: data.distance ?? 0,
    moving_time: data.moving_time ?? 0,
    type: sportType,
    sport_type: sportType,
    start_date_local: data.start_date_local ?? '',
    gear_id: data.gear_id ?? '',
    private_note: data.private_note ?? '',
    // Carimbo do fetch (design 2026-11-18, item 2): quando a mesma
    // atividade existe em duas cópias (rebuild × webhook), a lida do Strava
    // mais recente vence no merge — sem este campo não dá para saber qual
    // é a mais nova. Cópia antiga sem o campo vale 0.
    synced_at: getUnixTime(Date.now()),
  };
}

function mergeGearStats(
  previous: GearStats[],
  incoming: GearStats[],
): GearStats[] {
  const statsMap = new Map<string, GearStats>();

  previous.forEach((stat) => statsMap.set(stat.id, stat));

  incoming.forEach((newStat) => {
    const oldStat = statsMap.get(newStat.id);
    if (oldStat) {
      statsMap.set(newStat.id, {
        ...newStat,
        count: oldStat.count + newStat.count,
        distance: oldStat.distance + newStat.distance,
        movingTime: oldStat.movingTime + newStat.movingTime,
        equipments: [...oldStat.equipments, ...newStat.equipments],
      });
    } else {
      statsMap.set(newStat.id, newStat);
    }
  });

  return Array.from(statsMap.values());
}

export {
  mergeGearStats,
  saveRemote,
  updateActivityInArray,
  mergeActivities,
};
