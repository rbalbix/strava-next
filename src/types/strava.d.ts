/**
 * Augmentação dos tipos do SDK `strava` — plano 64-bit, Fase 3.
 *
 * O Strava passou a devolver `id_str` (id em string exato) no REST desde
 * 13/11/2026, mas o pacote `strava@3.1.0` não declara o campo: sem ele,
 * `stravaIdOf` não compila e o id acima de 2^53 só chega arredondado no
 * `number` do JSON.parse. Todas as interfaces alvo são re-exportadas pelo
 * pacote (não type aliases), então a augmentação funciona.
 *
 * Fallback: enquanto `id_str` não existir na resposta, `stravaIdOf` cai em
 * `String(id)` — comportamento idêntico ao de hoje para ids ≤ 2^53.
 */
import 'strava';

declare module 'strava' {
  interface SummaryActivity {
    /**
     * Id em string exato (Strava, 13/11/2026). Ausente em respostas
     * antigas/cachadas — trate como opcional sempre.
     */
    id_str?: string;
  }

  interface DetailedActivity {
    id_str?: string;
  }

  interface MetaAthlete {
    id_str?: string;
  }

  interface SummaryAthlete {
    id_str?: string;
  }

  interface DetailedAthlete {
    id_str?: string;
  }
}
