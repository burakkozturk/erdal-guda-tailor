import { useEffect, useMemo, useRef, useState } from 'react';
import { getFabrics } from '../api/fabricApi';
import type { FabricResponse } from '../api/fabricApi';
import type { PantConfig, PantFasteningStyle, PantPleatStyle } from '../types/pant';
import { ConfiguratorAccordion } from './ConfiguratorAccordion';
import './JacketConfigurator.css';

// ---------------------------------------------------------------------------
// Display labels (Turkish)
// ---------------------------------------------------------------------------

const FASTENING_LABELS: Record<PantFasteningStyle, string> = {
  'centered':               'Orta',
  'no-button':              'Düğmesiz',
  'off-centered':           'Yan Düğmeli',
  'off-centered-buttonless':'Yan Düğmesiz',
};

const PLEAT_LABELS: Record<PantPleatStyle, string> = {
  'none':           'Düz',
  'single-pleated': 'Tek Pli',
  'double-pleated': 'Çift Pli',
};

// ---------------------------------------------------------------------------
// Config shapes from /api/pants/config
// ---------------------------------------------------------------------------

interface ConfigLayer {
  path: string;
  z: number;
  fabric: boolean;
  rotation?: number;
  zones?: unknown[] | null;
}

interface PantConfigJson {
  base: ConfigLayer[];
  fastenings: Record<string, { layers: ConfigLayer[] }>;
  pleats: Record<string, { layers: ConfigLayer[] }>;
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
  config: PantConfigJson,
  fasteningStyle: string,
  pleatStyle: string,
  fabricKey: string,
): ViewerLayer[] {
  const fabricDir = fabricKey.replace(/-/g, '_');

  const rawLayers: ConfigLayer[] = [
    ...config.base,
    ...(config.fastenings[fasteningStyle]?.layers ?? []),
    ...(config.pleats[pleatStyle]?.layers ?? []),
  ];

  // UI filters (config kept intact so standalone pipeline still produces them):
  //  - zapatos: decorative shoe layer, hidden in configurator
  //  - all z=30 layers: dark silhouette/positioning masks (base body mask + fastening masks)
  const filteredLayers = rawLayers.filter((layer) => {
    const filename = layer.path.split('/').pop() ?? '';
    if (filename.includes('zapatos')) return false;
    if (layer.z === 30) return false;
    return true;
  });

  filteredLayers.sort((a, b) => a.z - b.z);

  const result: ViewerLayer[] = [];
  for (const layer of filteredLayers) {
    const filename = layer.path.split('/').pop() ?? '';
    if (layer.fabric) {
      if (!fabricKey) continue;
      // Generated: /assets/pant/generated/{fabricDir}/{filename}
      result.push({ key: layer.path, z: layer.z, src: `/assets/pant/generated/${fabricDir}/${filename}` });
    } else {
      // Static: /assets/pant/{path-without-leading-"pants/"}
      const relativePath = layer.path.replace(/^pants\//, '');
      result.push({ key: layer.path, z: layer.z, src: `/assets/pant/${relativePath}` });
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface PantConfiguratorProps {
  value: PantConfig;
  onChange: (config: PantConfig) => void;
  readOnly?: boolean;
  mode?: 'full' | 'viewer-only' | 'controls-only';
  showUpload?: boolean;
  viewerBackground?: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function PantConfigurator({
  value,
  onChange,
  readOnly = false,
  mode = 'full',
  viewerBackground,
}: PantConfiguratorProps) {
  const [pantConfig, setPantConfig] = useState<PantConfigJson | null>(null);
  const [fabrics, setFabrics] = useState<FabricResponse[]>([]);

  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; });
  const initialValueRef = useRef(value);

  useEffect(() => {
    fetch('/api/pants/config')
      .then((r) => {
        if (!r.ok) throw new Error('pant_config yüklenemedi');
        return r.json() as Promise<PantConfigJson>;
      })
      .then(setPantConfig)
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
    if (!pantConfig) return [];
    return buildLayers(pantConfig, value.fasteningStyle, value.pleatStyle, value.fabricKey);
  }, [pantConfig, value.fasteningStyle, value.pleatStyle, value.fabricKey]);

  const fasteningStyles = Object.keys(FASTENING_LABELS) as PantFasteningStyle[];
  const pleatStyles = Object.keys(PLEAT_LABELS) as PantPleatStyle[];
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
        <span className="jc-optionGroupLabel">Kapama Stili</span>
        <div className="jc-optionButtons">
          {fasteningStyles.map((style) => (
            <button
              key={style}
              type="button"
              className={value.fasteningStyle === style ? 'jc-optionButton active' : 'jc-optionButton'}
              onClick={() => onChange({ ...value, fasteningStyle: style })}
              disabled={readOnly}
            >
              {FASTENING_LABELS[style]}
            </button>
          ))}
        </div>
      </div>
      <div className="jc-optionGroup">
        <span className="jc-optionGroupLabel">Pli Stili</span>
        <div className="jc-optionButtons">
          {pleatStyles.map((style) => (
            <button
              key={style}
              type="button"
              className={value.pleatStyle === style ? 'jc-optionButton active' : 'jc-optionButton'}
              onClick={() => onChange({ ...value, pleatStyle: style })}
              disabled={readOnly}
            >
              {PLEAT_LABELS[style]}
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
          onError={() => console.error('Pantolon katmanı yüklenemedi:', layer.src)}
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
