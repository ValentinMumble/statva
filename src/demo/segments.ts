import {Segment} from '../models/segments';
import {Activity} from '../models/strava';
import {seeded} from './random';

/** Made-up segments around Annecy for the demo's KOM hunt: a few records held, some close, most far. */

const SEED = 20261202;
const HOME: [number, number] = [45.899, 6.129];

// Name, length (m), average grade (%), sport.
const SEGMENTS: [string, number, number, string][] = [
  ['Col de la Forclaz depuis Vesonne', 8300, 7.3, 'Ride'],
  ['Semnoz par Quintal', 16500, 6.9, 'Ride'],
  ['Col de Leschaux', 11800, 3.8, 'Ride'],
  ['Montée de Talloires', 1900, 5.6, 'Ride'],
  ['Sprint du Pâquier', 420, 0.1, 'Ride'],
  ['Piste cyclable Sévrier - Duingt', 5200, 0.2, 'Ride'],
  ['Bout du lac TT', 7400, -0.1, 'Ride'],
  ['Côte de Bluffy', 2600, 6.1, 'Ride'],
  ['Descente du Semnoz', 9100, -6.4, 'Ride'],
  ['Col du Marais', 3900, 4.7, 'Ride'],
  ['Montée de Veyrier', 1300, 7.8, 'Ride'],
  ['Faux plat de Doussard', 3100, 1.4, 'Ride'],
  ['Col de la Croix Fry', 12400, 6.6, 'Ride'],
  ['Rampe des Puisots', 2200, 8.9, 'Ride'],
  ['Avenue d’Albigny', 1500, 0, 'Ride'],
  ['Descente de la Forclaz', 6800, -7.1, 'Ride'],
  ['Col de Bluffy par Menthon', 4100, 5.2, 'Ride'],
  ['Route de Thônes', 9600, 1.8, 'Ride'],
  ['Mur de Saint-Jorioz', 600, 10.5, 'Ride'],
  ['Col de Tamié', 9900, 4.4, 'Ride'],
  ['Chemin du Taillefer (gravel)', 3400, 5.9, 'Ride'],
  ['Forêt du Crêt du Maure (gravel)', 2800, 3.3, 'Ride'],
  ['Descente de Leschaux', 10900, -3.9, 'Ride'],
  ['Relance de Lathuile', 800, 2.6, 'Ride'],
  ['Tour du lac, côté est', 14200, 0.4, 'Ride'],
  ['Tour du Pâquier', 1800, 0, 'Run'],
  ['Montée du château', 500, 9.2, 'Run'],
  ['Quai de la Tournette', 900, 0.1, 'Run'],
  ['Bord du lac, Marquisats', 2400, 0, 'Run'],
  ['Sentier du Mont Veyrier', 3600, 14.5, 'Run'],
];

/** The demo's segments: best times set on its own rides and runs, records read "today". */
const demoSegments = (activities: Activity[], today: Date = new Date()): Segment[] => {
  const random = seeded(SEED);
  const outings = (sport: string) =>
    activities.filter(
      ({sport_type, trainer}) => !trainer && ('Run' === sport ? 'Run' === sport_type : 'Ride' === sport_type),
    );

  return SEGMENTS.map(([name, distance, grade, sport], index) => {
    const pool = outings(sport);
    const outing = pool[random.integer(0, Math.max(0, pool.length - 1))];
    // Flat speed 38 km/h for the record on a bike, slower as it climbs; 19 km/h on foot.
    const recordKmh =
      'Run' === sport
        ? 19 - Math.max(0, grade) * 0.8
        : Math.max(14, 44 - Math.max(0, grade) * 3.4 - Math.min(0, grade) * 2.2);
    const kom = Math.max(20, Math.round(distance / (recordKmh / 3.6)));
    // A record held now and then, a handful within reach, the rest well behind.
    const roll = random.next();
    const behind = roll < 0.08 ? 0 : roll < 0.35 ? random.between(0.01, 0.09) : random.between(0.1, 0.6);
    const best = Math.round(kom * (1 + behind));
    const start: [number, number] = [HOME[0] + random.between(-0.14, 0.14), HOME[1] + random.between(-0.12, 0.2)];
    const heading = random.between(0, 2 * Math.PI);
    const span = distance / 111320;

    return {
      id: String(9100000 + index),
      name,
      sport,
      distance,
      grade,
      climb: grade >= 6 && distance > 8000 ? 1 : grade >= 4 && distance > 3000 ? 3 : 0,
      start,
      end: [
        start[0] + Math.cos(heading) * span,
        start[1] + (Math.sin(heading) * span) / Math.cos((HOME[0] * Math.PI) / 180),
      ],
      city: 'Annecy',
      best,
      bestDate: String(outing?.start_date_local ?? today.toISOString()).slice(0, 10),
      bestActivity: outing?.id ?? '',
      tries: random.integer(1, 24),
      rank: 0 === behind ? 1 : behind < 0.04 ? random.integer(2, 10) : null,
      kom,
      komAt: today.getTime(),
      athletes: random.integer(40, 6000),
      efforts: random.integer(6000, 60000),
    };
  });
};

export {demoSegments};
