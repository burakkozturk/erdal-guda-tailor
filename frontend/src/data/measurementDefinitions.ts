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

const imagesByOrder = Object.entries(imageModules).reduce<Record<number, string>>((result, [path, src]) => {
  const order = extractOrderFromPath(path);
  if (order && !result[order]) {
    result[order] = src;
  }
  return result;
}, {});

const baseDefinitions = [
  ['boyun_capi', 'Boyun Çapı'],
  ['boyun_koku_sol_omuz_ucu_mesafe', 'Boyun Kökü ile Sol Omuz Ucu Arası Mesafe'],
  ['boyun_koku_sag_omuz_ucu_mesafe', 'Boyun Kökü ile Sağ Omuz Ucu Arası Mesafe'],
  ['omuz_genisligi', 'Omuz Genişliği'],
  ['sirt_genisligi', 'Sırt Genişliği'],
  ['gogus_capi', 'Göğüs Çapı'],
  ['gobek_capi', 'Göbek Çapı'],
  ['bel_kemer_capi', 'Bel Kemer Çapı'],
  ['basen_kalca_capi', 'Basen Kalça Çapı'],
  ['etek_boyu', 'Etek Boyu'],
  ['sol_boyun_gogus_yukseklik', 'Sol Boyun Göğüs Yüksekliği'],
  ['sol_omuz_gogus_yukseklik', 'Sol Omuz Göğüs Yüksekliği'],
  ['sol_kol_omuz_kesisim_capi', 'Sol Kol Omuz Kesişim Çapı'],
  ['sol_kol_boyu', 'Sol Kol Boyu'],
  ['sol_pazu_capi', 'Sol Pazu Çapı'],
  ['sol_dirsek', 'Sol Dirsek'],
  ['sol_bilek_capi', 'Sol Bilek Çapı'],
  ['sag_boyun_gogus_yukseklik', 'Sağ Boyun Göğüs Yüksekliği'],
  ['sag_omuz_gogus_yukseklik', 'Sağ Omuz Göğüs Yüksekliği'],
  ['sag_kol_omuz_kesisim_capi', 'Sağ Kol Omuz Kesişim Çapı'],
  ['sag_kol_boyu', 'Sağ Kol Boyu'],
  ['sag_pazu_capi', 'Sağ Pazu Çapı'],
  ['sag_dirsek', 'Sağ Dirsek'],
  ['sag_bilek_capi', 'Sağ Bilek Çapı'],
  ['ceket_etek_boyu_sirttan', 'Ceket Etek Boyu Sırttan'],
  ['gogus_genisligi', 'Göğüs Genişliği'],
  ['gobek_genisligi', 'Göbek Genişliği'],
  ['sol_ust_bacak_baldir_adele_capi', 'Sol Üst Bacak Baldır Adele Çapı'],
  ['sol_diz', 'Sol Diz'],
  ['sol_alt_bacak_adele_capi', 'Sol Alt Bacak Adele Çapı'],
  ['sol_ayak_bilegi_capi', 'Sol Ayak Bileği Çapı'],
  ['sol_bacak_bel_bilek_boyu', 'Sol Bacak Bel Bilek Boyu'],
  ['sol_bacak_bilek_boyu', 'Sol Bacak Bilek Boyu'],
  ['sag_ust_bacak_baldir_capi', 'Sağ Üst Bacak Baldır Çapı'],
  ['sag_diz', 'Sağ Diz'],
  ['sag_alt_bacak_adele_capi', 'Sağ Alt Bacak Adele Çapı'],
  ['sag_ayak_bilegi_capi', 'Sağ Ayak Bileği Çapı'],
  ['sag_bacak_bel_bilek_boyu', 'Sağ Bacak Bel Bilek Boyu'],
  ['sag_bacak_bilek_boyu', 'Sağ Bacak Bilek Boyu'],
] as const;

export const measurementDefinitions: MeasurementDefinition[] = baseDefinitions.map(([key, label], index) => {
  const order = index + 1;
  return {
    order,
    key,
    label,
    unit: 'cm',
    imageSrc: imagesByOrder[order],
  };
});
