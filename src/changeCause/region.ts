/**
 * WO-C1 — approximate geographic region buckets from observation centroids.
 * Display/reporting level only ("reliably computable affected region"),
 * never a historical claim. Shared by the DB build and the PoC sampler.
 */

export function regionOf(lon: number, lat: number): string {
  if (lon >= -25 && lon <= 62 && lat >= 35 && lat <= 72) return 'europe';
  if (lon >= -20 && lon <= 62 && lat >= 12 && lat < 35) return 'mena';
  if (lon >= -20 && lon <= 52 && lat < 12) return 'subsaharan_africa';
  if (lon >= 60 && lon <= 100 && lat >= 5 && lat < 40) return 'south_central_asia';
  if (lon >= 95 && lon <= 150 && lat >= 20 && lat <= 60) return 'east_asia';
  if (lon >= 60 && lon <= 150 && lat >= 0 && lat < 20) return 'southeast_asia';
  if (lon >= -170 && lon <= -50 && lat > 13) return 'north_america';
  if (lon >= -85 && lon <= -30 && lat <= 13) return 'south_america';
  if ((lon >= 110 && lon <= 180 && lat < 0) || (lon >= -180 && lon <= -140 && lat < 0))
    return 'oceania';
  return 'unclassified';
}

export const REGION_LABELS: Record<string, string> = {
  europe: 'Europe',
  mena: 'the Middle East and North Africa',
  subsaharan_africa: 'Sub-Saharan Africa',
  south_central_asia: 'South and Central Asia',
  east_asia: 'East Asia',
  southeast_asia: 'Southeast Asia',
  north_america: 'North America',
  south_america: 'South America',
  oceania: 'Oceania',
  unclassified: '',
};

/** Human-readable region label, or '' when unclassified. */
export function regionLabel(bucket: string | null): string {
  if (!bucket) return '';
  return REGION_LABELS[bucket] ?? '';
}
