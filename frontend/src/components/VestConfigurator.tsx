import { useEffect, useMemo, useRef, useState } from 'react';
import { getFabrics } from '../api/fabricApi';
import type { FabricResponse } from '../api/fabricApi';
import type { VestConfig, VestLapelShape, VestLapelWidth, VestStylePrefix } from '../types/vest';
import { vestLapelKey } from '../types/vest';
import { ConfiguratorAccordion } from './ConfiguratorAccordion';
import './JacketConfigurator.css';

// ---------------------------------------------------------------------------
// Display labels (Turkish)
// ---------------------------------------------------------------------------

const STYLE_OPTIONS: { value: VestStylePrefix; label: string }[] = [
  { value: 'single-4btn', label: 'Tek Sıra 4 Düğme' },
  { value: 'single-5btn', label: 'Tek Sıra 5 Düğme' },
  { value: 'double-6btn', label: 'Çift Sıra 6 Düğme' },
];

const WIDTH_OPTIONS: { value: VestLapelWidth; label: string }[] = [
  { value: 'narrow', label: 'Dar'  },
  { value: 'medium', label: 'Orta' },
];

const SHAPE_OPTIONS: { value: VestLapelShape; label: string }[] = [
  { value: 'notch', label: 'Notch'   },
  { value: 'peak',  label: 'Peak'    },
  { value: 'shawl', label: 'Şal'     },
  { value: 'no',    label: 'Yakasız' },
];

// ---------------------------------------------------------------------------
// Config shapes from /api/vests/config
// ---------------------------------------------------------------------------

interface ConfigLayer {
  path: string;
  z: number;
  fabric: boolean;
  rotation?: number;
  zones?: unknown[] | null;
}

interface VestConfigJson {
  base: ConfigLayer[];
  lapels: Record<string, { layers: ConfigLayer[] }>;
  'hip-pocket': Record<string, { layers: ConfigLayer[] }>;
}

interface ViewerLayer {
  key: string;
  z: number;
  src: string;
}

// ---------------------------------------------------------------------------
// Layer resolution
// ---------------------------------------------------------------------------

function buildLayers(
  config: VestConfigJson,
  stylePrefix: string,
  lapelStyle: string,
  fabricKey: string,
): ViewerLayer[] {
  // fabricKey is the fabricId (already underscores); replace just in case
  const fabricDir = fabricKey.replace(/-/g, '_');

  const rawLayers: ConfigLayer[] = [
    ...config.base,
    ...(config.lapels[lapelStyle]?.layers ?? []),
  ];

  // Show only the correct back panel and bottom hem for the selected breasted style.
  // double-6btn uses espalda+double_breasted; single-4/5btn uses espalda+single_breasted.
  // The bottom_single_breasted hem layer has no double-breasted equivalent, so hide it for DB.
  const filteredLayers = rawLayers.filter(layer => {
    const filename = layer.path.split('/').pop() ?? '';
    if (stylePrefix === 'double-6btn') {
      if (filename.includes('bottom_single_breasted')) return false;
      if (filename.includes('espalda+single_breasted')) return false;
    } else {
      if (filename.includes('espalda+double_breasted')) return false;
      if (filename.includes('bottom_double_breasted')) return false;
    }
    return true;
  });

  filteredLayers.sort((a, b) => a.z - b.z);

  const result: ViewerLayer[] = [];
  for (const layer of filteredLayers) {
    const filename = layer.path.split('/').pop() ?? '';
    if (layer.fabric) {
      if (!fabricKey) continue;
      // Generated: /assets/vest/generated/{fabricDir}/{filename}
      result.push({ key: layer.path, z: layer.z, src: `/assets/vest/generated/${fabricDir}/${filename}` });
    } else {
      // Static: /assets/vest/{path-without-leading-"vest/"}
      const relativePath = layer.path.replace(/^vest\//, '');
      result.push({ key: layer.path, z: layer.z, src: `/assets/vest/${relativePath}` });
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface VestConfiguratorProps {
  value: VestConfig;
  onChange: (config: VestConfig) => void;
  readOnly?: boolean;
  mode?: 'full' | 'viewer-only' | 'controls-only';
  showUpload?: boolean;
  viewerBackground?: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function VestConfigurator({
  value,
  onChange,
  readOnly = false,
  mode = 'full',
  viewerBackground,
}: VestConfiguratorProps) {
  const [vestConfig, setVestConfig] = useState<VestConfigJson | null>(null);
  const [fabrics, setFabrics] = useState<FabricResponse[]>([]);

  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; });
  const initialValueRef = useRef(value);

  useEffect(() => {
    fetch('/api/vests/config')
      .then((r) => {
        if (!r.ok) throw new Error('vest_config yüklenemedi');
        return r.json() as Promise<VestConfigJson>;
      })
      .then(setVestConfig)
      .catch(console.error);
  }, []);

  useEffect(() => {
    getFabrics('JACKET')
      .then((data) => {
        setFabrics(data);
        if (data.length > 0 && !initialValueRef.current.fabricKey) {
          const first = data[0];
          onChangeRef.current({
            ...initialValueRef.current,
            fabricKey: first.fabricId,
            fabricLabel: first.name,
          });
        }
      })
      .catch(console.error);
  }, []);

  const layers = useMemo<ViewerLayer[]>(() => {
    if (!vestConfig) return [];
    return buildLayers(vestConfig, value.stylePrefix, vestLapelKey(value), value.fabricKey);
  }, [vestConfig, value.stylePrefix, value.lapelWidth, value.lapelShape, value.fabricKey]);

  const effectiveFabricKey = value.fabricKey || fabrics[0]?.fabricId || '';

  // ---------------------------------------------------------------------------
  // Reusable JSX blocks
  // ---------------------------------------------------------------------------

  const fabricBar = fabrics.length > 0 ? (
    <div className="jc-fabricBar">
      <span className="jc-fabricBarLabel">Kumaş</span>
      <div className="jc-fabricCards">
        {fabrics.map((fabric) => (
          <button
            key={fabric.fabricId}
            type="button"
            className={fabric.fabricId === effectiveFabricKey ? 'jc-fabricCard active' : 'jc-fabricCard'}
            onClick={() => onChange({ ...value, fabricKey: fabric.fabricId, fabricLabel: fabric.name })}
            disabled={readOnly}
          >
            <div className="jc-fabricSwatch">
              {fabric.swatchUrl ? (
                <img
                  src={fabric.swatchUrl}
                  alt=""
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                />
              ) : (
                <div className="jc-fabricSwatchFallback" />
              )}
            </div>
            <div className="jc-fabricInfo">
              <span className="jc-fabricLabel">{fabric.name}</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  ) : null;

  const styleBar = (
    <div className="jc-optionBar">
      <div className="jc-optionGroup">
        <span className="jc-optionGroupLabel">STİL</span>
        <div className="jc-optionButtons">
          {STYLE_OPTIONS.map(({ value: v, label }) => (
            <button
              key={v}
              type="button"
              className={value.stylePrefix === v ? 'jc-optionButton active' : 'jc-optionButton'}
              onClick={() => onChange({ ...value, stylePrefix: v })}
              disabled={readOnly}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {value.lapelShape !== 'shawl' && value.lapelShape !== 'no' && (
        <div className="jc-optionGroup">
          <span className="jc-optionGroupLabel">YAKA GENİŞLİĞİ</span>
          <div className="jc-optionButtons">
            {WIDTH_OPTIONS.map(({ value: v, label }) => (
              <button
                key={v}
                type="button"
                className={value.lapelWidth === v ? 'jc-optionButton active' : 'jc-optionButton'}
                onClick={() => onChange({ ...value, lapelWidth: v })}
                disabled={readOnly}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="jc-optionGroup">
        <span className="jc-optionGroupLabel">YAKA</span>
        <div className="jc-optionButtons">
          {SHAPE_OPTIONS.map(({ value: v, label }) => (
            <button
              key={v}
              type="button"
              className={value.lapelShape === v ? 'jc-optionButton active' : 'jc-optionButton'}
              onClick={() => onChange({ ...value, lapelShape: v })}
              disabled={readOnly}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  const viewerInner = (
    <div className="jc-viewer">
      {layers.map((layer) => (
        <img
          key={layer.key}
          src={layer.src}
          alt=""
          className="jc-layer"
          style={{ zIndex: layer.z }}
          draggable={false}
          onError={() => console.error('Yelek katmanı yüklenemedi:', layer.src)}
        />
      ))}
    </div>
  );

  // ---------------------------------------------------------------------------
  // Mode-specific renders
  // ---------------------------------------------------------------------------

  if (mode === 'viewer-only') {
    return (
      <div
        className="jc-viewer-standalone"
        style={viewerBackground ? { background: viewerBackground } : undefined}
      >
        {viewerInner}
      </div>
    );
  }

  if (mode === 'controls-only') {
    return (
      <ConfiguratorAccordion
        sections={[
          { key: 'fabric', title: 'Kumaş', content: fabricBar },
          { key: 'style', title: 'Stil', content: styleBar },
        ]}
      />
    );
  }

  // mode === 'full'
  return (
    <div className="jc-root">
      {fabricBar}
      {styleBar}
      <div className="jc-viewerCard">{viewerInner}</div>
    </div>
  );
}
