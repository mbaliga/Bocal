"use client";

import {
  ArrowLeft,
  Box,
  ExternalLink,
  Eye,
  Info,
  Maximize2,
  Minimize2,
  MousePointer2,
  RefreshCw,
  Rotate3D,
  ScanSearch,
  ShieldCheck,
  Wind,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { FingeringChart } from "./FingeringChart";
import { FINGERING_CHARTS } from "./fingering-charts";
import { ImportedInstrumentCanvas, type InstrumentViewId } from "./ImportedInstrumentCanvas";
import { INSTRUMENTS, type InstrumentId } from "./instruments";
import { ModelLookPanel } from "./ModelLookPanel";
import { defaultOboeLook, loadModelLook, saveModelLook, type ModelLook } from "./model-looks";
import type { NotationSystem } from "./notation";
import "./styles/model-look.css";
import "./styles/model-stage.css";

const OBOE_VIEWS: Array<{ id: InstrumentViewId; label: string }> = [
  { id: "front", label: "Front" },
  { id: "left", label: "Left" },
  { id: "right", label: "Right" },
  { id: "back", label: "Back" },
];

/**
 * The 3D anatomy preview for the oboe -- and, by honest borrowing, for the
 * cor anglais. Bocal has no cor anglais model: the cor anglais shares the
 * oboe's conservatoire key system but is a distinct instrument (longer body,
 * bulb bell, bocal, pitched in F), so a non-oboe caller gets an explicit
 * banner saying the model, photos and credits on screen are an oboe's.
 */
export function OboeLab({
  onBack,
  instrumentId = "oboe",
  notation = "western",
  saTonic = 0,
  viewPreset: viewPresetProp,
  onViewPresetChange,
}: {
  onBack: () => void;
  instrumentId?: InstrumentId;
  notation?: NotationSystem;
  saTonic?: number;
  /** Optional: the camera preset the dock pill holds. Leave both out and the lab keeps its own choice. */
  viewPreset?: InstrumentViewId;
  onViewPresetChange?: (next: InstrumentViewId) => void;
}) {
  const instrument = INSTRUMENTS[instrumentId];
  const isOboe = instrumentId === "oboe";
  const chart = FINGERING_CHARTS[instrumentId];
  const [ownViewPreset, setOwnViewPreset] = useState<InstrumentViewId>("front");
  const viewPreset = viewPresetProp ?? ownViewPreset;
  const setViewPreset = useCallback((next: InstrumentViewId) => {
    setOwnViewPreset(next);
    onViewPresetChange?.(next);
  }, [onViewPresetChange]);
  const [resetView, setResetView] = useState(0);
  const [immersive, setImmersive] = useState(false);
  const [selectedPart, setSelectedPart] = useState<{ name: string; category: string } | null>(null);
  const selectPart = useCallback((part: { name: string; category: string } | null) => setSelectedPart(part), []);
  const [look, setLook] = useState<ModelLook>(() => loadModelLook(instrumentId, defaultOboeLook()));
  const [lookInstrumentId, setLookInstrumentId] = useState(instrumentId);

  // Re-hydrate the look when the instrument identity changes (adjusting
  // state during render, not in an effect, so this never cascades).
  if (instrumentId !== lookInstrumentId) {
    setLookInstrumentId(instrumentId);
    setLook(loadModelLook(instrumentId, defaultOboeLook()));
  }

  const updateLook = useCallback((next: Partial<ModelLook>) => {
    setLook((current) => {
      const merged = { ...current, ...next };
      saveModelLook(instrumentId, merged);
      return merged;
    });
  }, [instrumentId]);

  useEffect(() => {
    if (!immersive) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => event.key === "Escape" && setImmersive(false);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [immersive]);

  return (
    <div className="sax-lab-view oboe-lab-view">
      <header className="lab-header">
        <div>
          <button className="back-link" onClick={onBack}><ArrowLeft size={15} /> Tuner</button>
          <p className="eyebrow">Instrument lab · {instrument.name} anatomy preview</p>
          <h1>Explore the {instrument.shortName.toLowerCase()} up close.</h1>
          <p>Turn the {isOboe ? "oboe" : "model"}, zoom in, and tap the keywork to see how it is put together. A fingering chart is below, checked against published references but not yet by an oboe teacher.</p>
        </div>
        <span className="preview-status"><Eye size={15} /> Anatomy preview</span>
      </header>

      {!isOboe && (
        <div className="lab-instrument-notice">
          <Info size={15} />
          <p>
            The model, photos and credits below are an oboe&apos;s, because that is the only double-reed instrument
            Bocal has a licensed model for. The {instrument.name.toLowerCase()} shares the oboe&apos;s conservatoire
            key system, but it is a distinct instrument: a longer body, a bulb bell, and a bocal (the curved crook
            Bocal is named after), and it sounds a fifth lower than written. The fingering chart below is the
            oboe&apos;s too -- the key system is the same, but no one has confirmed every fingering carries over
            note-for-note to the {instrument.name.toLowerCase()}.
          </p>
        </div>
      )}

      <div className="oboe-workspace">
        <div className={`model-experience-column ${immersive ? "is-immersive" : ""}`}>
          <div className="model-experience-dock">
            <div className="experience-dock-summary"><MousePointer2 size={15} /><span><strong>Explore the mechanism</strong><small>Drag to orbit. Tap without dragging to inspect a component.</small></span></div>
            <div className="experience-dock-actions">
              <button aria-label="Reset oboe view" onClick={() => setResetView((value) => value + 1)}><RefreshCw size={14} /><span>Reset</span></button>
              <button aria-label={immersive ? "Exit immersive view" : "Open immersive view"} className={immersive ? "is-active" : ""} onClick={() => setImmersive((value) => !value)}>{immersive ? <Minimize2 size={14} /> : <Maximize2 size={14} />}<span>{immersive ? "Exit" : "Focus"}</span></button>
            </div>
            <div className="experience-view-presets" aria-label="Oboe view presets">
              {OBOE_VIEWS.map((preset) => (
                <button key={preset.id} className={viewPreset === preset.id ? "is-active" : ""} aria-pressed={viewPreset === preset.id} onClick={() => setViewPreset(preset.id)}>{preset.label}</button>
              ))}
            </div>
          </div>
          <section className="model-stage oboe-model-stage">
            <ImportedInstrumentCanvas
              src="/models/oboe-howarth-s20c.glb"
              label="Interactive three-dimensional Howarth Conservatoire S20C oboe reference"
              viewPreset={viewPreset}
              resetView={resetView}
              isolateRootName="Oboe"
              inspectParts
              onPartSelect={selectPart}
              modelId="oboe"
              look={look}
            />
            <div className="oboe-model-badge">
              <small>Reference instrument</small>
              <strong>Howarth S20C</strong>
              <span>Uniform bronze study · source geometry preserved</span>
            </div>
            <div className="drag-hint"><Rotate3D size={15} /> <span className="drag-hint-fine">Drag to orbit</span><span className="drag-hint-touch">Swipe sideways to turn</span></div>
          </section>
          <ModelLookPanel look={look} onChange={updateLook} instrumentKind="oboe" />
        </div>

        <aside className="oboe-inspector">
          <span className="panel-kicker"><ScanSearch size={14} /> Part inspector</span>
          {selectedPart ? (
            <div className="selected-oboe-part">
              <i><Box size={18} /></i>
              <small>{selectedPart.category}</small>
              <h2>{selectedPart.name}</h2>
              <p>This is the part name supplied with the model. It identifies the shape you tapped, not a confirmed fingering function.</p>
            </div>
          ) : (
            <div className="selected-oboe-part is-empty">
              <i><MousePointer2 size={18} /></i>
              <small>Nothing selected</small>
              <h2>Tap the keywork.</h2>
              <p>Bocal will outline it and show the part name supplied with the model.</p>
            </div>
          )}

          <div className="oboe-truth-card">
            <Info size={17} />
            <div><strong>Useful for</strong><p>Getting oriented and seeing how the rods, springs, caps, body and keywork sit together.</p></div>
          </div>
          <div className="oboe-truth-card">
            <ShieldCheck size={17} />
            <div><strong>Not checked yet</strong><p>The fingering chart below is method-book consensus, cross-checked against two published references -- not yet reviewed by an oboe specialist. Pad motion and part names above come from the 3D model only.</p></div>
          </div>

          <a className="model-credit" href="https://sketchfab.com/3d-models/oboe-howarth-conservatoire-s20c-instrument-bfa1bb7fd7ef4f7c9d3c843f481a38c8" target="_blank" rel="noreferrer">
            <Wind size={15} /> “Oboe – Howarth Conservatoire S20C” by WarderiiK · CC BY 4.0 <ExternalLink size={13} />
          </a>
          <a className="model-license-link" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
            License text · CC BY 4.0 <ExternalLink size={13} />
          </a>
        </aside>
      </div>

      {chart && (
        <section className="oboe-chart-section">
          <header className="oboe-chart-heading">
            <p className="eyebrow">Fingering chart</p>
            <h2>{isOboe ? "The standard oboe fingerings." : `The oboe's fingerings, on the ${instrument.shortName.toLowerCase()}.`}</h2>
          </header>
          <FingeringChart
            chart={chart}
            instrument={instrument}
            notation={notation}
            tonic={saTonic}
            chartOwnerName={isOboe ? undefined : "oboe"}
          />
        </section>
      )}
    </div>
  );
}
