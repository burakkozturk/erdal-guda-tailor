import { useEffect, useMemo, useRef, useState } from 'react';
import { getFabrics } from '../api/fabricApi';
import type { FabricResponse } from '../api/fabricApi';
import type { TuxedoConfig, TuxedoStyle, LapelStyle, LapelWidth, PocketStyle } from '../types/tuxedo';
import { ConfiguratorAccordion } from './ConfiguratorAccordion';
import './TuxedoConfigurator.css';

// ---------------------------------------------------------------------------
// Manifest types — match the shape produced by tools/build-manifest.mjs.
// ---------------------------------------------------------------------------

interface ManifestLayerOptions {
  breastStyle?: 'single' | 'double' | 'mao';
  buttonCount?: number;
  lapelWidth?: 'slim' | 'standard' | 'wide';
  lapelStyle?: 'notch' | 'peak' | 'shawl' | 'mao';
  pocketStyle?: 'with_flap' | 'double_welted' | 'patched';
  third?: boolean;
  bodyPart?: string;
  length?: 'long';
  hemline?: 'open';
}

interface ManifestLayer {
  id: string;
  category: string;
  file: string;
  src: string;
  zIndex: number;
  kind: string;
  options: ManifestLayerOptions;
  fabricDependent?: boolean;
}

interface TuxedoManifest {
  garment: string;
  assetRoot?: string;
  categories?: {
    base?: ManifestLayer[];
    lapels?: ManifestLayer[];
    'hip-pocket'?: ManifestLayer[];
    misc?: ManifestLayer[];
  };
}

interface ViewerLayer {
  key: string;
  src: string;
  zIndex: number;
  isPants: boolean;
}

// ---------------------------------------------------------------------------
// Option labels (Turkish)
// ---------------------------------------------------------------------------

const STYLE_LABELS: Record<TuxedoStyle, string> = {
  single_breasted_1: 'Tek Sıra 1 Düğme',
  single_breasted_2: 'Tek Sıra 2 Düğme',
  double_breasted_2: 'Çift Sıra 2 Düğme',
  double_breasted_4: 'Çift Sıra 4 Düğme',
  double_breasted_6: 'Çift Sıra 6 Düğme',
};

const LAPEL_STYLE_LABELS: Record<LapelStyle, string> = {
  notch: 'Çentikli',
  peak:  'Sivri',
  shawl: 'Şal',
};

const LAPEL_WIDTH_LABELS: Record<LapelWidth, string> = {
  narrow: 'Dar',
  medium: 'Orta',
  wide:   'Geniş',
};

const POCKET_STYLE_LABELS: Record<PocketStyle, string> = {
  no_pocket:         'Cepsiz',
  double_welt:       'Çift Welt',
  double_welt_third: 'Çift Welt ×3',
  with_flap:         'Kapaklı',
  with_flap_third:   'Kapaklı ×3',
};

const ALL_STYLES: TuxedoStyle[] = [
  'single_breasted_1',
  'single_breasted_2',
  'double_breasted_2',
  'double_breasted_4',
  'double_breasted_6',
];
const ALL_LAPEL_STYLES: LapelStyle[]  = ['notch', 'peak', 'shawl'];
const ALL_LAPEL_WIDTHS: LapelWidth[]  = ['narrow', 'medium', 'wide'];
const ALL_POCKET_STYLES: PocketStyle[] = [
  'no_pocket', 'double_welt', 'double_welt_third', 'with_flap', 'with_flap_third',
];

// ---------------------------------------------------------------------------
// Layer resolution
// ---------------------------------------------------------------------------

function parseStyle(style: TuxedoStyle): { breasted: string; buttons: number } {
  const parts = style.split('_');
  const buttons = parseInt(parts[parts.length - 1], 10);
  const breasted = parts.slice(0, -1).join('_'); // 'single_breasted' | 'double_breasted'
  return { breasted, buttons };
}

// ---------------------------------------------------------------------------
// Pant classification — the build-manifest output does NOT separate jacket
// from pant layers, so we detect pants by filename token (same strategy as
// SuitConfigurator.classifySuitLayer).
// ---------------------------------------------------------------------------

const PANT_TOKENS = ['pant', 'pantalon', 'pleats_', 'front_pocket', 'back_pocket', '+cut_'];

function isPantLayer(file: string): boolean {
  const s = file.toLowerCase();
  return PANT_TOKENS.some((t) => s.includes(t));
}

// Map TuxedoConfig's LapelWidth ('narrow' | 'medium' | 'wide') to the
// manifest's lapelWidth ('slim' | 'standard' | 'wide') produced by the
// build-manifest token parser.
const LAPEL_WIDTH_TO_MANIFEST: Record<LapelWidth, 'slim' | 'standard' | 'wide'> = {
  narrow: 'slim',
  medium: 'standard',
  wide:   'wide',
};

// Map TuxedoConfig's PocketStyle to the manifest's pocketStyle + third flag.
function tuxedoPocketToManifest(p: PocketStyle): {
  pocketStyle: 'with_flap' | 'double_welted' | null;
  third: boolean;
} {
  switch (p) {
    case 'no_pocket':         return { pocketStyle: null,           third: false };
    case 'with_flap':         return { pocketStyle: 'with_flap',    third: false };
    case 'with_flap_third':   return { pocketStyle: 'with_flap',    third: true  };
    case 'double_welt':       return { pocketStyle: 'double_welted', third: false };
    case 'double_welt_third': return { pocketStyle: 'double_welted', third: true  };
  }
}

function buildLayers(config: TuxedoConfig, manifest: TuxedoManifest): ViewerLayer[] {
  // Guard: optional chaining + fallback empty arrays so a partially-loaded
  // or unexpected-shape manifest can never trip an "undefined is not iterable"
  // / "Cannot read .map of undefined" exception during render.
  const baseLayers  = manifest.categories?.base          ?? [];
  const lapelLayers = manifest.categories?.lapels        ?? [];
  const pocketLayers = manifest.categories?.['hip-pocket'] ?? [];

  const { breasted, buttons } = parseStyle(config.style);
  const wantBreastStyle: 'single' | 'double' =
    breasted === 'double_breasted' ? 'double' : 'single';
  const wantLapelWidth = LAPEL_WIDTH_TO_MANIFEST[config.lapelWidth];
  const wantLapelStyle = config.lapelStyle; // notch | peak | shawl — same names in manifest
  const { pocketStyle: wantPocketStyle, third: wantThird } =
    tuxedoPocketToManifest(config.pocketStyle);

  // fabricId reserved for future fabric-generated layer routing
  // const fabricId = config.fabricKey || '';

  function srcFor(layer: ManifestLayer): string {
    // Always use the static asset path from the manifest.
    // layer.src is already '/assets/tuxedo/...' as baked by build-manifest;
    // fall back to constructing from layer.file if src is missing.
    return layer.src || `/assets/tuxedo/${layer.file}`;
  }

  function make(layer: ManifestLayer, isPants: boolean): ViewerLayer {
    return {
      key: `${layer.zIndex}_${layer.file}`,
      src: srcFor(layer),
      zIndex: layer.zIndex,
      isPants,
    };
  }

  // A. BASE — all base layers; pants vs jacket determined by filename.
  const pickedBase: ViewerLayer[] = (baseLayers ?? []).map((l) =>
    make(l, isPantLayer(l.file)),
  );

  // B. LAPEL / NECK — match by options against the user's selection.
  //    The lapels category contains both kind='neck' and 'neckWithBreastPocket';
  //    we pick a single matching neck, plus the wide-lapel integrated breast-
  //    pocket variant when applicable.
  const pickedLapel: ViewerLayer[] = [];
  let suppressedBreastPocket = false;

  const wideEligible =
    wantLapelWidth === 'wide' &&
    ((wantBreastStyle === 'single' && (buttons === 1 || buttons === 2)) ||
     (wantBreastStyle === 'double' && buttons === 2));

  if (wideEligible) {
    const combined = (lapelLayers ?? []).find(
      (l) =>
        l.kind === 'neckWithBreastPocket' &&
        l.options?.breastStyle === wantBreastStyle &&
        l.options?.buttonCount === buttons &&
        l.options?.lapelWidth === wantLapelWidth &&
        l.options?.lapelStyle === wantLapelStyle,
    );
    if (combined) {
      pickedLapel.push(make(combined, false));
      suppressedBreastPocket = true;
    }
  }

  if (!suppressedBreastPocket) {
    const plainNeck = (lapelLayers ?? []).find(
      (l) =>
        l.kind === 'neck' &&
        l.options?.breastStyle === wantBreastStyle &&
        l.options?.buttonCount === buttons &&
        l.options?.lapelWidth === wantLapelWidth &&
        l.options?.lapelStyle === wantLapelStyle,
    );
    if (plainNeck) pickedLapel.push(make(plainNeck, false));
  }

  // C. HIP-POCKET / BREAST-POCKET — match by options. Standalone breast
  //    pocket is suppressed when a neckWithBreastPocket variant was chosen.
  const pickedPocket: ViewerLayer[] = [];
  for (const layer of pocketLayers ?? []) {
    // The manifest stores the standalone breast pocket under kind='neckWithBreastPocket'
    // inside the hip-pocket category (file: breast_pocket_classic.png).
    if (layer.kind === 'breastPocket' || layer.kind === 'neckWithBreastPocket') {
      if (suppressedBreastPocket) continue;
      if (config.lapelStyle === 'shawl') continue; // shawl lapels: no breast pocket
      pickedPocket.push(make(layer, false));
      continue;
    }
    if (layer.kind === 'hipPocket') {
      if (wantPocketStyle === null) continue; // no_pocket
      if (
        layer.options?.pocketStyle === wantPocketStyle &&
        !!layer.options?.third === wantThird
      ) {
        pickedPocket.push(make(layer, false));
      }
    }
  }

  const result = [...pickedBase, ...pickedLapel, ...pickedPocket].sort(
    (a, b) => a.zIndex - b.zIndex || a.key.localeCompare(b.key),
  );

  console.log(
    '[Tuxedo] base:', pickedBase.length,
    'lapel:', pickedLapel.length,
    'pocket:', pickedPocket.length,
    'total:', result.length,
  );

  return result;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface TuxedoConfiguratorProps {
  value: TuxedoConfig;
  onChange: (config: TuxedoConfig) => void;
  readOnly?: boolean;
  mode?: 'full' | 'viewer-only' | 'controls-only' | 'controls-all';
  activeTab?: 'fabric' | 'style';
  showUpload?: boolean;
  viewerBackground?: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function TuxedoConfigurator({
  value,
  onChange,
  readOnly = false,
  mode = 'full',
  activeTab = 'fabric',
  viewerBackground,
}: TuxedoConfiguratorProps) {
  const [manifest, setManifest] = useState<TuxedoManifest | null>(null);
  const [fabrics, setFabrics] = useState<FabricResponse[]>([]);

  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; });

  useEffect(() => {
    fetch('/assets/tuxedo/manifest.json')
      .then((r) => {
        if (!r.ok) throw new Error('tuxedo/manifest.json yüklenemedi');
        return r.json() as Promise<TuxedoManifest>;
      })
      .then(setManifest)
      .catch(console.error);
  }, []);

  useEffect(() => {
    getFabrics('JACKET')
      .then(setFabrics)
      .catch(console.error);
  }, []);

  const layers = useMemo<ViewerLayer[]>(() => {
    if (!manifest) return [];
    return buildLayers(value, manifest);
  }, [manifest, value]);

  // ---------------------------------------------------------------------------
  // Reusable JSX blocks
  // ---------------------------------------------------------------------------

  const fabricBar = fabrics.length > 0 ? (
    <div className="tc-fabricBar">
      <span className="tc-fabricBarLabel">Kumaş</span>
      <div className="tc-fabricCards">
        {fabrics.map((fabric) => (
          <button
            key={fabric.key}
            type="button"
            className={fabric.fabricId === value.fabricKey ? 'tc-fabricCard active' : 'tc-fabricCard'}
            onClick={() => onChange({ ...value, fabricKey: fabric.fabricId, fabricLabel: fabric.name })}
            disabled={readOnly}
          >
            <div className="tc-fabricSwatch">
              {fabric.swatchUrl ? (
                <img
                  src={fabric.swatchUrl}
                  alt=""
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                />
              ) : (
                <div className="tc-fabricSwatchFallback" />
              )}
            </div>
            <div className="tc-fabricInfo">
              <span className="tc-fabricLabel">{fabric.name}</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  ) : null;

  const styleBar = (
    <div className="tc-styleBar">
      <span className="tc-styleBarLabel">Smokin Stili</span>
      <div className="tc-styleButtons">
        {ALL_STYLES.map((s) => (
          <button
            key={s}
            type="button"
            className={s === value.style ? 'tc-styleButton active' : 'tc-styleButton'}
            onClick={() => onChange({ ...value, style: s })}
            disabled={readOnly}
          >
            {STYLE_LABELS[s]}
          </button>
        ))}
      </div>
    </div>
  );

  const optionBar = (
    <div className="tc-optionBar">
      <div className="tc-optionGroup">
        <span className="tc-optionGroupLabel">Yaka Stili</span>
        <div className="tc-optionButtons">
          {ALL_LAPEL_STYLES.map((ls) => (
            <button
              key={ls}
              type="button"
              className={ls === value.lapelStyle ? 'tc-optionButton active' : 'tc-optionButton'}
              onClick={() => onChange({ ...value, lapelStyle: ls })}
              disabled={readOnly}
            >
              {LAPEL_STYLE_LABELS[ls]}
            </button>
          ))}
        </div>
      </div>
      <div className="tc-optionGroup">
        <span className="tc-optionGroupLabel">Yaka Genişliği</span>
        <div className="tc-optionButtons">
          {ALL_LAPEL_WIDTHS.map((lw) => (
            <button
              key={lw}
              type="button"
              className={lw === value.lapelWidth ? 'tc-optionButton active' : 'tc-optionButton'}
              onClick={() => onChange({ ...value, lapelWidth: lw })}
              disabled={readOnly}
            >
              {LAPEL_WIDTH_LABELS[lw]}
            </button>
          ))}
        </div>
      </div>
      <div className="tc-optionGroup">
        <span className="tc-optionGroupLabel">Cep Stili</span>
        <div className="tc-optionButtons">
          {ALL_POCKET_STYLES.map((ps) => (
            <button
              key={ps}
              type="button"
              className={ps === value.pocketStyle ? 'tc-optionButton active' : 'tc-optionButton'}
              onClick={() => onChange({ ...value, pocketStyle: ps })}
              disabled={readOnly}
            >
              {POCKET_STYLE_LABELS[ps]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  // ---------------------------------------------------------------------------
  // Mode-specific renders
  // ---------------------------------------------------------------------------

  // Per-layer transforms — matches the SuitConfigurator pattern. Jacket
  // halves shift up, pant halves shift down. Applied per-image so each
  // layer keeps its own zIndex within the shared viewer stacking context.
  const TUXEDO_LAYER_TRANSFORM = {
    jacket: 'scale(0.78) translateY(-22%)',
    pant:   'scale(0.78) translateY(30%)',
  } as const;

  const viewerStack = (
    <div className="tc-viewer">
      {layers.map((layer) => (
        <img
          key={layer.key}
          src={layer.src}
          alt=""
          className="tc-layer"
          style={{
            zIndex: layer.zIndex,
            transform: layer.isPants
              ? TUXEDO_LAYER_TRANSFORM.pant
              : TUXEDO_LAYER_TRANSFORM.jacket,
            transformOrigin: '50% 50%',
          }}
          draggable={false}
          onError={() => console.error('Tuxedo katmanı yüklenemedi:', layer.src)}
        />
      ))}
    </div>
  );

  if (mode === 'viewer-only') {
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: viewerBackground || 'transparent',
        }}
      >
        {viewerStack}
      </div>
    );
  }

  if (mode === 'controls-only') {
    if (activeTab === 'fabric') return <div className="tc-root">{fabricBar}</div>;
    return (
      <div className="tc-root">
        {styleBar}
        {optionBar}
      </div>
    );
  }

  if (mode === 'controls-all') {
    return (
      <ConfiguratorAccordion
        sections={[
          { key: 'fabric', title: 'Kumaş', content: fabricBar },
          {
            key: 'style',
            title: 'Stil',
            content: (
              <>
                {styleBar}
                {optionBar}
              </>
            ),
          },
        ]}
      />
    );
  }

  // mode === 'full'
  return (
    <div className="tc-root">
      {fabricBar}
      {styleBar}
      {optionBar}
      <div className="tc-viewerCard">{viewerStack}</div>
    </div>
  );
}
