import type { MeasurementDefinition } from '../types/measurement';

const imageModules = import.meta.glob('../assets/measurement_media/**/**/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

function extractOrderFromPath(path: string) {
  const folderMatch = path.match(/measurement_media\/(\d+)[^/]*\//);
  if (folderMatch) {
    return Number(folderMatch[1]);
  }

  const fileMatch = path.match(/\/(?:db-0*)?(\d+)\.png$/);
  return fileMatch ? Number(fileMatch[1]) : null;
}

const imagesByLegacyOrder = Object.entries(imageModules).reduce<Record<number, string>>((result, [path, src]) => {
  const order = extractOrderFromPath(path);
  if (order && !result[order]) {
    result[order] = src;
  }
  return result;
}, {});

// Tuple: [definitionKey, displayLabel, legacyOrder, sectionTitle]
//
// legacyOrder maps to the historic 1-39 image folder layout (preserved on
// disk under assets/measurement_media/<order>_<slug>). After the Sol/Sağ
// asymmetry cleanup we only keep "Sağ" + neutral measurements; legacyOrder
// remains so existing media still resolves correctly even though the
// public order numbers are renumbered sequentially.
const baseDefinitions = [
  ['boyun_capi',                        'Boyun Çapı',                                           1,  'Üst Beden'],
  ['boyun_koku_sag_omuz_ucu_mesafe',    'Boyun Kökü ile Sağ Omuz Ucu Arası Mesafe',             3,  'Üst Beden'],
  ['omuz_genisligi',                    'Omuz Genişliği',                                       4,  'Üst Beden'],
  ['sirt_genisligi',                    'Sırt Genişliği',                                       5,  'Üst Beden'],
  ['gogus_capi',                        'Göğüs Çapı',                                           6,  'Üst Beden'],
  ['gobek_capi',                        'Göbek Çapı',                                           7,  'Üst Beden'],
  ['bel_kemer_capi',                    'Bel Kemer Çapı',                                       8,  'Üst Beden'],
  ['basen_kalca_capi',                  'Basen Kalça Çapı',                                     9,  'Üst Beden'],
  ['etek_boyu',                         'Etek Boyu',                                            10, 'Üst Beden'],
  ['sag_boyun_gogus_yukseklik',         'Sağ Boyun Göğüs Yüksekliği',                           18, 'Üst Beden'],
  ['sag_omuz_gogus_yukseklik',          'Sağ Omuz Göğüs Yüksekliği',                            19, 'Üst Beden'],
  ['sag_kol_omuz_kesisim_capi',         'Sağ Kol Omuz Kesişim Çapı',                            20, 'Üst Beden'],
  ['sag_kol_boyu',                      'Sağ Kol Boyu',                                         21, 'Üst Beden'],
  ['sag_pazu_capi',                     'Sağ Pazu Çapı',                                        22, 'Üst Beden'],
  ['sag_dirsek',                        'Sağ Dirsek',                                           23, 'Üst Beden'],
  ['sag_bilek_capi',                    'Sağ Bilek Çapı',                                       24, 'Üst Beden'],
  ['ceket_etek_boyu_sirttan',           'Ceket Etek Boyu Sırttan',                              25, 'Üst Beden'],
  ['gogus_genisligi',                   'Göğüs Genişliği',                                      26, 'Üst Beden'],
  ['gobek_genisligi',                   'Göbek Genişliği',                                      27, 'Üst Beden'],
  ['sag_ust_bacak_baldir_capi',         'Sağ Üst Bacak Baldır Çapı',                            34, 'Sağ Bacak'],
  ['sag_diz',                           'Sağ Diz',                                              35, 'Sağ Bacak'],
  ['sag_alt_bacak_adele_capi',          'Sağ Alt Bacak Adele Çapı',                             36, 'Sağ Bacak'],
  ['sag_ayak_bilegi_capi',              'Sağ Ayak Bileği Çapı',                                 37, 'Sağ Bacak'],
  ['sag_bacak_bel_bilek_boyu',          'Sağ Bacak Bel Bilek Boyu',                             38, 'Sağ Bacak'],
  ['sag_bacak_bilek_boyu',              'Sağ Bacak Bilek Boyu',                                 39, 'Sağ Bacak'],
] as const;

export type MeasurementSection = 'Üst Beden' | 'Sağ Bacak';

export const measurementDefinitions: MeasurementDefinition[] = baseDefinitions.map(
  ([key, label, legacyOrder], index) => ({
    order: index + 1,
    key,
    label,
    unit: 'cm',
    imageSrc: imagesByLegacyOrder[legacyOrder],
  }),
);

export const measurementSectionFor: Record<string, MeasurementSection> = Object.fromEntries(
  baseDefinitions.map(([key, , , section]) => [key, section]),
);
