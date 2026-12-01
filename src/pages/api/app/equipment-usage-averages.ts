import type { EquipmentUsageAveragesResponse } from '../../../contracts/api';
import { REDIS_KEYS } from '../../../config';
import {
  withProtectedAPI,
  respondIfSessionMissing,
} from '../../../server/auth';
import { createStravaClient } from '../../../server/strava-client';
import { getAthlete } from '../../../services/athlete';
import { getLogger } from '../../../services/logger';
import redis from '../../../services/redis';
import { getAthleteAccessToken } from '../../../services/strava-auth';
import {
  getFreshEquipmentUsageAverages,
  rebuildEquipmentUsageAverages,
  toEquipmentUsageAveragesResponse,
} from '../../../services/equipment-usage-averages';
import type { AuthenticatedNextApiHandler } from '../../../server/auth';

type StoredActivityHistory = {
  lastUpdated: number;
  activities: unknown[];
};

function isStoredActivityHistory(
  value: unknown,
): value is StoredActivityHistory {
  if (!value || typeof value !== 'object') return false;
  const history = value as Partial<StoredActivityHistory>;
  return (
    typeof history.lastUpdated === 'number' &&
    Number.isFinite(history.lastUpdated) &&
    Array.isArray(history.activities)
  );
}

const EMPTY_RESPONSE: EquipmentUsageAveragesResponse = { bikes: [] };

const handler: AuthenticatedNextApiHandler = async (req, res, athleteId) => {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // A missing history is valid for a new athlete; there is nothing to average.
  // A malformed stored history, however, is an internal data error.
  try {
    const history = await redis.get<unknown>(REDIS_KEYS.activities(athleteId));
    if (history === null || history === undefined) {
      return res.status(200).json(EMPTY_RESPONSE);
    }
    if (!isStoredActivityHistory(history)) {
      throw new Error('Invalid stored activity history');
    }

    const cached = await getFreshEquipmentUsageAverages(
      athleteId,
      history.lastUpdated,
    );
    if (cached) {
      return res.status(200).json(toEquipmentUsageAveragesResponse(cached));
    }

    const tokens = await getAthleteAccessToken(athleteId);
    if (!tokens) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const strava = createStravaClient(tokens, {
      context: 'equipment-usage-averages',
      athleteId,
    });
    if (!strava) {
      return res.status(500).json({ error: 'Internal server error' });
    }

    const athlete = await getAthlete(strava, athleteId);
    const rebuilt = await rebuildEquipmentUsageAverages(
      athleteId,
      (Array.isArray(athlete.bikes) ? athlete.bikes : []).map((bike) => ({
        id: bike.id,
        name: bike.name,
      })),
    );
    if (!rebuilt) throw new Error('Could not rebuild equipment usage averages');

    return res.status(200).json(toEquipmentUsageAveragesResponse(rebuilt));
  } catch (error) {
    if (respondIfSessionMissing(res, error)) return;
    getLogger().error(
      { err: error, athleteId },
      'Failed to load equipment usage averages',
    );
    return res.status(500).json({ error: 'Internal server error' });
  }
};

export default withProtectedAPI(handler);
