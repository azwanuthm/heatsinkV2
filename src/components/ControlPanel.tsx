import { MATERIALS, SLIM_PRESETS } from '../config/slimPresets';
import {
  CoupledThermalResult,
  FinTopology,
  MaterialId,
  SlimCoolerParams,
} from '../core/types';
import { Download, Loader2, Box, Fan } from 'lucide-react';

interface Props {
  params: SlimCoolerParams;
  result: CoupledThermalResult;
  onUpdate: (patch: Partial<SlimCoolerParams>) => void;
  onSelectPreset: (presetId: string) => void;
  onExportSTEP: () => void;
  onExportHeatsinkSTL: () => void;
  onExportRotorSTL: () => void;
  isExportingStep: boolean;
}

interface SliderRowProps {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step: number;
  decimals?: number;
  onChange: (val: number) => void;
}

function SliderRow({
  label,
  value,
  unit,
  min,
  max,
  step,
  decimals = 0,
  onChange,
}: SliderRowProps) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-600">{label}</span>
        <span className="font-semibold text-slate-900">
          {value.toFixed(decimals)} {unit}
        </span>
      </div>
      <input
        type="range"
        className="cad-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  );
}

export default function ControlPanel({
  params,
  result,
  onUpdate,
  onSelectPreset,
  onExportSTEP,
  onExportHeatsinkSTL,
  onExportRotorSTL,
  isExportingStep,
}: Props) {
  // Had maksimum span bilah supaya poket sentiasa muat dalam heatsink
  const maxBladeSpan = Math.max(
    10,
    Math.floor(params.baseWidthMm / 2 - params.hubRadiusMm - params.tipClearanceMm - 5)
  );
  const maxRotorH = Math.max(6, Math.floor(result.finHeightMm - 1));

  return (
    <aside className="pointer-events-auto flex h-full w-[315px] flex-col rounded-2xl border border-slate-200/90 bg-white/92 shadow-lg backdrop-blur-md">
      {/* Kepala Panel */}
      <div className="border-b border-slate-100 px-4 py-3.5">
        <p className="text-[10px] font-bold uppercase tracking-wider text-blue-600">
          Makmal Maya & CAD Slim
        </p>
        <h1 className="text-sm font-bold text-slate-900">
          Penjana Heatsink & Kipas Embedded
        </h1>
        <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
          Reka profil slim, padankan lengkung P-Q & eksport STEP/STL untuk CFD.
        </p>
      </div>

      {/* Kandungan Boleh Tatal */}
      <div className="cad-scroll flex-1 space-y-4 overflow-y-auto px-4 py-3.5">
        {/* Seksyen 1: Pratetap Profil Slim */}
        <section className="space-y-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <h2 className="text-xs font-bold text-slate-800">
            1. Pratetap Profil Slim
          </h2>
          <div className="grid grid-cols-2 gap-1.5">
            {SLIM_PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => onSelectPreset(p.id)}
                className={`rounded-lg border px-2 py-1.5 text-left transition-all ${
                  params.presetId === p.id
                    ? 'border-blue-500 bg-blue-50 text-blue-700 shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
              >
                <div className="text-[11px] font-semibold leading-tight">
                  {p.label}
                </div>
                <div className="text-[9.5px] text-slate-500">{p.subtitle}</div>
              </button>
            ))}
          </div>
        </section>

        {/* Seksyen 2: Envelop & Heatsink */}
        <section className="space-y-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <h2 className="text-xs font-bold text-slate-800">
            2. Envelop & Geometri Sirip
          </h2>

          {/* Pilihan Topologi */}
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'square-pocket', label: 'Segi Empat Poket' },
                { id: 'radial', label: 'Sirip Jejari' },
              ] as { id: FinTopology; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => onUpdate({ topology: t.id })}
                className={`rounded-lg border py-1.5 text-[11px] font-semibold transition-all ${
                  params.topology === t.id
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Pilihan Bahan */}
          <div className="space-y-1">
            <span className="text-[11px] text-slate-600">Bahan & Kemasan</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(MATERIALS) as MaterialId[]).map((mId) => {
                const m = MATERIALS[mId];
                return (
                  <button
                    key={mId}
                    onClick={() => onUpdate({ materialId: mId })}
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] font-medium ${
                      params.materialId === mId
                        ? 'border-blue-500 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-full border border-slate-300"
                      style={{ backgroundColor: m.colorHex }}
                    />
                    <span className="truncate">{m.shortName}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <SliderRow
            label={params.topology === 'radial' ? 'Diameter Luar' : 'Lebar Tapak (W)'}
            value={params.baseWidthMm}
            unit="mm"
            min={65}
            max={110}
            step={2}
            onChange={(v) =>
              onUpdate({
                baseWidthMm: v,
                baseLengthMm: params.topology === 'radial' ? v : params.baseLengthMm,
              })
            }
          />

          {params.topology === 'square-pocket' && (
            <SliderRow
              label="Panjang Tapak (L)"
              value={params.baseLengthMm}
              unit="mm"
              min={65}
              max={110}
              step={2}
              onChange={(v) => onUpdate({ baseLengthMm: v })}
            />
          )}

          <SliderRow
            label="Ketinggian Envelop (H)"
            value={params.totalHeightMm}
            unit="mm"
            min={15}
            max={40}
            step={1}
            onChange={(v) => onUpdate({ totalHeightMm: v })}
          />

          <SliderRow
            label="Ketebalan Tapak (tb)"
            value={params.baseThicknessMm}
            unit="mm"
            min={2.5}
            max={8}
            step={0.5}
            decimals={1}
            onChange={(v) => onUpdate({ baseThicknessMm: v })}
          />

          <SliderRow
            label="Bilangan Sirip (N)"
            value={params.finCount}
            unit="unit"
            min={params.topology === 'radial' ? 24 : 14}
            max={params.topology === 'radial' ? 64 : 42}
            step={2}
            onChange={(v) => onUpdate({ finCount: v })}
          />

          <SliderRow
            label="Ketebalan Sirip (t)"
            value={params.finThicknessMm}
            unit="mm"
            min={0.6}
            max={2.2}
            step={0.1}
            decimals={1}
            onChange={(v) => onUpdate({ finThicknessMm: v })}
          />

          {params.topology === 'square-pocket' && (
            <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-[11px] font-medium text-slate-700">
              <input
                type="checkbox"
                checked={params.cableSlot}
                onChange={(e) => onUpdate({ cableSlot: e.target.checked })}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              Alur Kabel PWM 4-Wayar
            </label>
          )}
        </section>

        {/* Seksyen 3: Rotor & Kipas Embedded */}
        <section className="space-y-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-800">
              3. Rotor & Kipas Embedded
            </h2>
            <span className="rounded-md bg-blue-100/80 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
              Poket Ø{result.fan.pocketDiameterMm.toFixed(0)}mm
            </span>
          </div>

          <SliderRow
            label="Kelajuan Motor"
            value={params.rpm}
            unit="RPM"
            min={1000}
            max={5000}
            step={100}
            onChange={(v) => onUpdate({ rpm: v })}
          />

          <SliderRow
            label="Sasaran Halaju Paksi (Vz)"
            value={params.targetVz}
            unit="m/s"
            min={1.5}
            max={7.5}
            step={0.1}
            decimals={1}
            onChange={(v) => onUpdate({ targetVz: v })}
          />

          <label className="flex cursor-pointer items-center gap-2 text-[11px] font-medium text-slate-700">
            <input
              type="checkbox"
              checked={params.autoTwist}
              onChange={(e) => onUpdate({ autoTwist: e.target.checked })}
              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            Mod Auto-Twist (Free Vortex)
          </label>

          <SliderRow
            label="Sudut Serangan Sasaran (α)"
            value={params.targetAlphaDeg}
            unit="°"
            min={2.0}
            max={10.0}
            step={0.5}
            decimals={1}
            onChange={(v) => onUpdate({ targetAlphaDeg: v })}
          />

          <SliderRow
            label="Bilangan Bilah"
            value={params.bladeCount}
            unit="bilah"
            min={5}
            max={11}
            step={1}
            onChange={(v) => onUpdate({ bladeCount: v })}
          />

          <SliderRow
            label="Jejari Hab Motor"
            value={params.hubRadiusMm}
            unit="mm"
            min={9}
            max={20}
            step={0.5}
            decimals={1}
            onChange={(v) => onUpdate({ hubRadiusMm: v })}
          />

          <SliderRow
            label="Panjang Bilah (Span)"
            value={Math.min(params.bladeSpanMm, maxBladeSpan)}
            unit="mm"
            min={10}
            max={maxBladeSpan}
            step={0.5}
            decimals={1}
            onChange={(v) => onUpdate({ bladeSpanMm: v })}
          />

          <SliderRow
            label="Ketinggian Rotor"
            value={Math.min(params.rotorHeightMm, maxRotorH)}
            unit="mm"
            min={6}
            max={maxRotorH}
            step={1}
            onChange={(v) => onUpdate({ rotorHeightMm: v })}
          />

          <SliderRow
            label="Kelegaan Hujung (Tip Clearance)"
            value={params.tipClearanceMm}
            unit="mm"
            min={1.0}
            max={4.0}
            step={0.2}
            decimals={1}
            onChange={(v) => onUpdate({ tipClearanceMm: v })}
          />

          <SliderRow
            label="Sapuan Sabit (Sweep)"
            value={params.sweepMm}
            unit="mm"
            min={-4}
            max={12}
            step={0.5}
            decimals={1}
            onChange={(v) => onUpdate({ sweepMm: v })}
          />
        </section>

        {/* Seksyen 4: Beban Termal & Eksport CAD */}
        <section className="space-y-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <h2 className="text-xs font-bold text-slate-800">
            4. Beban Termal & Eksport CAD
          </h2>

          <SliderRow
            label="Kuasa Haba Cip (TDP)"
            value={params.tdpWatts}
            unit="W"
            min={15}
            max={125}
            step={5}
            onChange={(v) => onUpdate({ tdpWatts: v })}
          />

          <SliderRow
            label="Suhu Ambien"
            value={params.ambientTempC}
            unit="°C"
            min={20}
            max={45}
            step={1}
            onChange={(v) => onUpdate({ ambientTempC: v })}
          />

          <div className="space-y-1.5 pt-1">
            <button
              onClick={onExportSTEP}
              disabled={isExportingStep}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
            >
              {isExportingStep ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {isExportingStep
                ? 'Menjana Multi-Body .STEP...'
                : 'Eksport .STEP Multi-Body (CFD)'}
            </button>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={onExportHeatsinkSTL}
                className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <Box className="h-3 w-3 text-slate-500" />
                STL Heatsink
              </button>
              <button
                onClick={onExportRotorSTL}
                className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <Fan className="h-3 w-3 text-slate-500" />
                STL Rotor
              </button>
            </div>
          </div>
        </section>
      </div>
    </aside>
  );
}
