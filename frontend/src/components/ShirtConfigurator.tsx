import { useEffect, useMemo, useRef, useState } from 'react';
import { getFabrics } from '../api/fabricApi';
import type { FabricResponse } from '../api/fabricApi';
import type { ShirtConfig } from '../types/shirt';
import { ConfiguratorAccordion } from './ConfiguratorAccordion';
import './JacketConfigurator.css';

// ---------------------------------------------------------------------------
// Display names (Turkish)
// ---------------------------------------------------------------------------

const COLLAR_LABELS: Record<string, string> = {
  'new-kent': 'New Kent',
  'cutaway': 'Cutaway',
  'kent-collar': 'Kent',
  'long-collar': 'Uzun Yaka',
  'button-down': 'Düğmeli',
  'stand-up-collar': 'Dik Yaka',
  'wing-collar': 'Kanatlı',
  'rounded-collar': 'Yuvarlak',
  'short-classic': 'Kısa Klasik',
  'pinned-collar': 'Pimli',
};

const CUFF_LABELS: Record<string, string> = {
  'single-cuff-1-button': 'Tekli 1 Düğme',
  'single-cuff-2-buttons': 'Tekli 2 Düğme',
  'one-button-cut': 'Kesik 1 Düğme',
  'two-button-cut': 'Kesik 2 Düğme',
  'rounded-1-button': 'Yuvarlak 1 Düğme',
  'rounded-2-buttons': 'Yuvarlak 2 Düğme',
  'squared-french-cuff': 'Kare Fransız',
  'double-squared-french-cuff': 'Çift Kare Fransız',
  'rounded-french-cuff': 'Yuvarlak Fransız',
  'double-rounded-french-cuff': 'Çift Yuvarlak Fransız',
};

// ---------------------------------------------------------------------------
// Config shapes from /api/shirts/config
// ---------------------------------------------------------------------------

interface ConfigLayer {
  path: string;
  z: number;
  fabric: boolean;
  rotation?: number;
  zones?: unknown[] | null;
}

interface ShirtConfigJson {
  base: ConfigLayer[];
  collars: Record<string, {
    label: string;
    buttons: Record<string, ConfigLayer[]>;
  }>;
  cuffs: Record<string, {
    layers: ConfigLayer[];
  }>;
}

interface ViewerLayer {
  key: string;
  z: number;
  src: string;
  isShadow?: boolean;
}

// ---------------------------------------------------------------------------
// Layer resolution
// ---------------------------------------------------------------------------

function buildLayers(
  config: ShirtConfigJson,
  collarStyle: string,
  collarButtons: '1' | '2',
  cuffStyle: string,
  fabricKey: string,
): ViewerLayer[] {
  // fabricKey uses hyphens ("custom-my-fabric"); Python output dir uses underscores.
  const fabricDir = fabricKey.replace(/-/g, '_');

  const rawLayers: ConfigLayer[] = [
    ...config.base,
    ...(config.collars[collarStyle]?.buttons[collarButtons] ?? []),
    ...(config.cuffs[cuffStyle]?.layers ?? []),
  ];

  rawLayers.sort((a, b) => a.z - b.z);

  const result: ViewerLayer[] = [];
  for (const layer of rawLayers) {
    const filename = layer.path.split('/').pop() ?? '';
    // The `sombra` (studio drop-shadow) base PNG is rendered on a white
    // canvas, so against a dark background its off-white halo reads as a
    // glow around the shirt.  We still keep it — but flag it so the
    // component can render it with mix-blend-mode: multiply: white pixels
    // disappear on any background, while the dark studio shadow survives
    // on light backgrounds.
    const isShadow = filename.includes('sombra');
    if (layer.fabric) {
      if (!fabricKey) continue;
      // e.g. /assets/shirts/generated/custom_my_fabric/base__z12000__body+button_close_standard.png
      result.push({
        key: layer.path,
        z: layer.z,
        src: `/assets/shirts/generated/${fabricDir}/${filename}`,
        isShadow,
      });
    } else {
      // Strip leading "shirts/" from path to get the subfolder-relative path.
      const relativePath = layer.path.replace(/^shirts\//, '');
      result.push({
        key: layer.path,
        z: layer.z,
        src: `/assets/shirts/${relativePath}`,
        isShadow,
      });
    }
  }

  if (result.length > 0) {
    console.log(
      '[ShirtConfigurator] layers built — first 4 srcs:',
      result.slice(0, 4).map((l) => `z=${l.z} ${l.src}`),
    );
  }

  return result;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface ShirtConfiguratorProps {
  value: ShirtConfig;
  onChange: (config: ShirtConfig) => void;
  readOnly?: boolean;
  mode?: 'full' | 'viewer-only' | 'controls-only' | 'controls-all';
  activeTab?: 'fabric' | 'collar' | 'cuff';
  showUpload?: boolean;
  viewerBackground?: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function ShirtConfigurator({
  value,
  onChange,
  readOnly = false,
  mode = 'full',
  activeTab = 'fabric',
  viewerBackground,
}: ShirtConfiguratorProps) {
  const [shirtConfig, setShirtConfig] = useState<ShirtConfigJson | null>(null);
  const [fabrics, setFabrics] = useState<FabricResponse[]>([]);

  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; });
  const initialValueRef = useRef(value);

  useEffect(() => {
    fetch('/api/shirts/config')
      .then((r) => {
        if (!r.ok) throw new Error('shirt_config yüklenemedi');
        return r.json() as Promise<ShirtConfigJson>;
      })
      .then(setShirtConfig)
      .catch(console.error);
  }, []);

  useEffect(() => {
    getFabrics('SHIRT')
      .then((data) => {
        setFabrics(data);
        if (data.length > 0 && !initialValueRef.current.fabricKey) {
          const first = data[0];
          onChangeRef.current({
            ...initialValueRef.current,
            fabricKey: first.key,
            fabricLabel: first.name,
          });
        }
      })
      .catch(console.error);
  }, []);

  const layers = useMemo(() => {
    if (!shirtConfig) return [];
    return buildLayers(
      shirtConfig,
      value.collarStyle,
      value.collarButtons,
      value.cuffStyle,
      value.fabricKey,
    );
  }, [shirtConfig, value.collarStyle, value.collarButtons, value.cuffStyle, value.fabricKey]);

  const collarStyles = shirtConfig ? Object.keys(shirtConfig.collars) : [];
  const cuffStyles = shirtConfig
    ? Object.keys(shirtConfig.cuffs).filter((k) => !k.startsWith('_'))
    : [];

  const effectiveFabricKey = value.fabricKey || fabrics[0]?.key || '';

  // ---------------------------------------------------------------------------
  // Reusable JSX blocks
  // ---------------------------------------------------------------------------

  const fabricBar = fabrics.length > 0 ? (
    <div className="jc-fabricBar">
      <span className="jc-fabricBarLabel">Kumaş</span>
      <div className="jc-fabricCards">
        {fabrics.map((fabric) => (
          <button
            key={fabric.key}
            type="button"
            className={fabric.key === effectiveFabricKey ? 'jc-fabricCard active' : 'jc-fabricCard'}
            onClick={() => onChange({ ...value, fabricKey: fabric.key, fabricLabel: fabric.name })}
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

  const collarBar = (
    <div className="jc-optionBar">
      <div className="jc-optionGroup">
        <span className="jc-optionGroupLabel">Yaka Stili</span>
        <div className="jc-optionButtons">
          {collarStyles.map((style) => (
            <button
              key={style}
              type="button"
              className={value.collarStyle === style ? 'jc-optionButton active' : 'jc-optionButton'}
              onClick={() => onChange({ ...value, collarStyle: style })}
              disabled={readOnly}
            >
              {COLLAR_LABELS[style] ?? style}
            </button>
          ))}
        </div>
      </div>
      <div className="jc-optionGroup">
        <span className="jc-optionGroupLabel">Düğme Sayısı</span>
        <div className="jc-optionButtons">
          {(['1', '2'] as const).map((btn) => (
            <button
              key={btn}
              type="button"
              className={value.collarButtons === btn ? 'jc-optionButton active' : 'jc-optionButton'}
              onClick={() => onChange({ ...value, collarButtons: btn })}
              disabled={readOnly}
            >
              {btn} Düğme
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  const cuffBar = (
    <div className="jc-optionBar">
      <div className="jc-optionGroup">
        <span className="jc-optionGroupLabel">Manşet Stili</span>
        <div className="jc-optionButtons">
          {cuffStyles.map((style) => (
            <button
              key={style}
              type="button"
              className={value.cuffStyle === style ? 'jc-optionButton active' : 'jc-optionButton'}
              onClick={() => onChange({ ...value, cuffStyle: style })}
              disabled={readOnly}
            >
              {CUFF_LABELS[style] ?? style}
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
          style={{
            zIndex: layer.z,
            // Studio shadow PNG ships with a white canvas — multiply makes
            // the white pixels invisible on dark backgrounds (white × dark
            // = dark, so the halo disappears) while the actual shadow
            // pixels still subtract light on lighter backdrops.
            mixBlendMode: layer.isShadow ? 'multiply' : undefined,
          }}
          draggable={false}
          onError={() => console.error('Gömlek katmanı yüklenemedi:', layer.src)}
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
    if (activeTab === 'fabric') return <div className="jc-root">{fabricBar}</div>;
    if (activeTab === 'collar') return <div className="jc-root">{collarBar}</div>;
    return <div className="jc-root">{cuffBar}</div>;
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
                {collarBar}
                {cuffBar}
              </>
            ),
          },
        ]}
      />
    );
  }

  // mode === 'full'
  return (
    <div className="jc-root">
      {fabricBar}
      {collarBar}
      {cuffBar}
      <div className="jc-viewerCard">{viewerInner}</div>
    </div>
  );
}
