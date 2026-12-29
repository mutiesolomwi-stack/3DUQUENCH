/**
 * Complete list of all 47 official counties of Kenya (First Schedule, Constitution of Kenya),
 * sorted alphabetically for fast scanning in dropdown menus.
 */
export const KENYAN_COUNTIES = [
  'Baringo',
  'Bomet',
  'Bungoma',
  'Busia',
  'Elgeyo-Marakwet',
  'Embu',
  'Garissa',
  'Homa Bay',
  'Isiolo',
  'Kajiado',
  'Kakamega',
  'Kericho',
  'Kiambu',
  'Kilifi',
  'Kirinyaga',
  'Kisii',
  'Kisumu',
  'Kitui',
  'Kwale',
  'Laikipia',
  'Lamu',
  'Machakos',
  'Makueni',
  'Mandera',
  'Marsabit',
  'Meru',
  'Migori',
  'Mombasa',
  "Murang'a",
  'Nairobi',
  'Nakuru',
  'Nandi',
  'Narok',
  'Nyamira',
  'Nyandarua',
  'Nyeri',
  'Samburu',
  'Siaya',
  'Taita-Taveta',
  'Tana River',
  'Tharaka-Nithi',
  'Trans Nzoia',
  'Turkana',
  'Uasin Gishu',
  'Vihiga',
  'Wajir',
  'West Pokot',
] as const;

export type KenyanCounty = (typeof KENYAN_COUNTIES)[number];

/**
 * Returns all 47 Kenyan counties, preserving an existing custom/legacy value if one is
 * already stored on a school record so select controls never drop the current value.
 */
export function getCountyOptions(currentCounty?: string | null): string[] {
  const trimmed = currentCounty?.trim();
  if (!trimmed) return [...KENYAN_COUNTIES];
  const exists = KENYAN_COUNTIES.some(
    (c) => c.toLowerCase() === trimmed.toLowerCase()
  );
  return exists ? [...KENYAN_COUNTIES] : [trimmed, ...KENYAN_COUNTIES];
}
