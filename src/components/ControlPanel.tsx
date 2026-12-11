import {
  MATERIALS,
  MINI_CHALLENGES,
  PARADOX_SCENARIOS,
  SLIM_PRESETS,
  TIM_OPTIONS,
} from '../config/slimPresets';
import {
  CoupledThermalResult,
  FinTopology,
  MaterialId,
  ReferenceSnapshot,
  SlimCoolerParams,
  StudioTab,
  SweepMode,
  TimId,
} from '../core/types';
import {
  Box,
  CheckCircle2,
  Circle,
  Fan,
  Flame,
  FlaskConical,
  Lock,
  RotateCcw,
  Trash2,
} from 'lucide-react';

interface Props {
  activeTab: StudioTab;
  onSelectTab: (tab: StudioTab) => void;
  params: SlimCoolerParams;
  result: CoupledThermalResult;
  isCustomPreset: boolean;
  refA: ReferenceSnapshot | null;
  onUpdate: (patch: Partial<SlimCoolerParams>) => void;
  onSelectPreset: (presetId: string) => void;
  onLoadParadox: (scenarioId: string) => void;
  onLockA: () => void;
  onClearA: () => void;
  onRestoreA: () => void;
}

interface SliderRowProps {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step: number;
  decimals?: number;
  hint?: string;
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
  hint,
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
      {hint && <p className="text-[9.5px] leading-tight text-slate-400">{hint}</p>}
    </div>
  );
}

const TABS: { id: StudioTab; label: string; icon: typeof Box }[] = [
  { id: 'heatsink', label: '1. Sirip', icon: Box },
  { id: 'fan', label: '2. Kipas', icon: Fan },
  { id: 'thermal', label: '3. Haba', icon: Flame },
  { id: 'compare', label: '4. Uji', icon: FlaskConical },
];

export default function ControlPanel({
  activeTab,
  onSelectTab,
  params,
  result,
  isCustomPreset,
  refA,
  onUpdate,
  onSelectPreset,
  onLoadParadox,
  onLockA,
  onClearA,
  onRestoreA,
}: Props) {
  const minFootprint =
    params.topology === 'radial'
      ? params.baseWidthMm
      : Math.min(params.baseWidthMm, params.baseLengthMm);
  const ringExtra = params.barrierRing ? 1.5 : 0;
  const maxBladeSpan = Math.max(
    8,
    Math.floor(minFootprint / 2 - params.hubRadiusMm - params.tipClearanceMm - ringExtra - 4)
  );
  const maxRotorH = Math.max(6, Math.floor(result.finHeightMm - 1));
  const selectedMat = MATERIALS[params.materialId];

  return (
    <aside className="pointer-events-auto flex h-full max-h-[calc(100vh-2rem)] w-[332px] flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white/92 shadow-lg backdrop-blur-md">
      {/* Kepala Studio */}
      <div className="shrink-0 border-b border-slate-100 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] font-bold uppercase tracking-wider text-blue-600">
            Studio CAD &amp; Makmal SWFS
          </p>
          {isCustomPreset && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[9.5px] font-bold text-amber-800">
              Tersuai
            </span>
          )}
        </div>
        <h1 className="text-sm font-bold text-slate-900">
          Heatsink Slim &amp; Kipas Embedded
        </h1>
      </div>

      {/* Bar 4 Tab Aliran Kerja Jurutera */}
      <div className="shrink-0 border-b border-slate-100 bg-slate-50/80 px-2.5 py-2">
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-200/70 p-1">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onSelectTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10px] font-bold transition-all ${
                  active
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Kandungan Tab (Tatal dalaman kemas, sifar limpahan skrin) */}
      <div className="cad-scroll flex-1 space-y-3.5 overflow-y-auto px-3.5 py-3">
        {/* ================= TAB 1: HEATSINK GEOMETRY ================= */}
        {activeTab === 'heatsink' && (
          <>
            <section className="space-y-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <h2 className="text-xs font-bold text-slate-800">Pratetap Profil Slim</h2>
              <div className="grid grid-cols-2 gap-1.5">
                {SLIM_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => onSelectPreset(p.id)}
                    className={`rounded-lg border px-2 py-1.5 text-left transition-all ${
                      params.presetId === p.id && !isCustomPreset
                        ? 'border-blue-500 bg-blue-50 text-blue-700 shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-[11px] font-semibold leading-tight">{p.label}</div>
                    <div className="text-[9.5px] text-slate-500">{p.subtitle}</div>
                  </button>
                ))}
              </div>
            </section>

            <section className="space-y-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <h2 className="text-xs font-bold text-slate-800">Topologi &amp; Bahan Industri</h2>

              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'square-pocket', label: 'Segi Empat Poket' },
                    { id: 'radial', label: 'Sirip Jejari (Radial)' },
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

              <div className="space-y-1.5">
                <span className="text-[11px] text-slate-600">Aloi Logam &amp; Proses Industri</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(MATERIALS) as MaterialId[]).map((mId) => {
                    const m = MATERIALS[mId];
                    return (
                      <button
                        key={mId}
                        onClick={() => onUpdate({ materialId: mId })}
                        className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left transition-all ${
                          params.materialId === mId
                            ? 'border-blue-500 bg-blue-50 text-blue-900 shadow-sm'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-full border border-slate-300"
                          style={{ backgroundColor: m.colorHex }}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-[10.5px] font-bold leading-tight">
                            {m.shortName}
                          </div>
                          <div className="truncate text-[9px] text-slate-500">
                            k={m.kThermal} · {(m.density / 1000).toFixed(1)} g/cm³
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
                <p className="rounded-lg bg-white/80 px-2 py-1 text-[9.5px] leading-snug text-slate-500 border border-slate-100">
                  <strong>{selectedMat.processTag}:</strong> {selectedMat.tradeoffNote}
                </p>
              </div>
            </section>

            <section className="space-y-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-slate-800">Dimensi Envelop &amp; Sirip</h2>
                <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-700">
                  Celah {result.finGapMm.toFixed(2)} mm
                </span>
              </div>

              <SliderRow
                label={params.topology === 'radial' ? 'Diameter Luar (D)' : 'Lebar Tapak (W)'}
                value={params.baseWidthMm}
                unit="mm"
                min={40}
                max={160}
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
                  min={40}
                  max={160}
                  step={2}
                  onChange={(v) => onUpdate({ baseLengthMm: v })}
                />
              )}

              <SliderRow
                label="Ketinggian Envelop (H)"
                value={params.totalHeightMm}
                unit="mm"
                min={12}
                max={75}
                step={1}
                onChange={(v) => onUpdate({ totalHeightMm: v })}
              />

              <SliderRow
                label="Ketebalan Tapak (tb)"
                value={params.baseThicknessMm}
                unit="mm"
                min={2.0}
                max={15.0}
                step={0.5}
                decimals={1}
                onChange={(v) => onUpdate({ baseThicknessMm: v })}
              />

              <SliderRow
                label="Bilangan Sirip (N)"
                value={params.finCount}
                unit="unit"
                min={params.topology === 'radial' ? 12 : 8}
                max={params.topology === 'radial' ? 90 : 80}
                step={2}
                onChange={(v) => onUpdate({ finCount: v })}
              />

              <SliderRow
                label="Ketebalan Sirip (t)"
                value={params.finThicknessMm}
                unit="mm"
                min={0.4}
                max={4.0}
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
          </>
        )}

        {/* ================= TAB 2: FAN GEOMETRY ================= */}
        {activeTab === 'fan' && (
          <>
            <section className="space-y-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-slate-800">Dimensi Rotor &amp; Poket</h2>
                <span className="rounded bg-blue-100/80 px-1.5 py-0.5 text-[9.5px] font-bold text-blue-700">
                  Poket Ø{result.fan.pocketDiameterMm.toFixed(1)}mm
                </span>
              </div>

              <SliderRow
                label="Bilangan Bilah (B)"
                value={params.bladeCount}
                unit="bilah"
                min={3}
                max={15}
                step={1}
                onChange={(v) => onUpdate({ bladeCount: v })}
              />

              <SliderRow
                label="Jejari Hab Motor"
                value={params.hubRadiusMm}
                unit="mm"
                min={7}
                max={32}
                step={0.5}
                decimals={1}
                onChange={(v) => onUpdate({ hubRadiusMm: v })}
              />

              <SliderRow
                label="Panjang Bilah (Span)"
                value={Math.min(params.bladeSpanMm, maxBladeSpan)}
                unit="mm"
                min={8}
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
                min={0.5}
                max={6.0}
                step={0.1}
                decimals={1}
                onChange={(v) => onUpdate({ tipClearanceMm: v })}
              />

              <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-[11px] font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={params.barrierRing}
                  onChange={(e) => onUpdate({ barrierRing: e.target.checked })}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                Barrier Ring (Gelang Hujung Axial-Tech)
              </label>
            </section>

            <section className="space-y-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <h2 className="text-xs font-bold text-slate-800">Sudut Twist Bilah (Geometri Tetap)</h2>

              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={params.autoTwist}
                  onChange={(e) => onUpdate({ autoTwist: e.target.checked })}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                Mod Auto-Twist (Free Vortex)
              </label>

              {params.autoTwist ? (
                <div className="space-y-2 rounded-lg border border-blue-100 bg-blue-50/40 p-2.5">
                  <SliderRow
                    label="RPM Reka Bentuk Bilah"
                    value={params.designRpm}
                    unit="RPM"
                    min={1000}
                    max={6000}
                    step={100}
                    hint="Mengunci sudut bilah fizikal; laras RPM Ujian di Tab 3."
                    onChange={(v) => onUpdate({ designRpm: v })}
                  />
                  <SliderRow
                    label="Sasaran Halaju Paksi (Vz)"
                    value={params.targetVz}
                    unit="m/s"
                    min={1.0}
                    max={10.0}
                    step={0.1}
                    decimals={1}
                    onChange={(v) => onUpdate({ targetVz: v })}
                  />
                  <SliderRow
                    label="Sudut Serangan Reka Bentuk (α)"
                    value={params.targetAlphaDeg}
                    unit="°"
                    min={1.0}
                    max={10.0}
                    step={0.5}
                    decimals={1}
                    onChange={(v) => onUpdate({ targetAlphaDeg: v })}
                  />
                </div>
              ) : (
                <div className="space-y-2 rounded-lg border border-amber-100 bg-amber-50/50 p-2.5">
                  <SliderRow
                    label="Sudut Twist Pangkal (Root)"
                    value={params.rootTwistDeg}
                    unit="°"
                    min={15}
                    max={70}
                    step={1}
                    onChange={(v) => onUpdate({ rootTwistDeg: v })}
                  />
                  <SliderRow
                    label="Sudut Twist Hujung (Tip)"
                    value={params.tipTwistDeg}
                    unit="°"
                    min={8}
                    max={55}
                    step={1}
                    onChange={(v) => onUpdate({ tipTwistDeg: v })}
                  />
                </div>
              )}
            </section>

            <section className="space-y-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <h2 className="text-xs font-bold text-slate-800">Pelan Bilah, Sweep &amp; Aerofoil</h2>

              <SliderRow
                label="Kord Pangkal (Root Chord)"
                value={params.rootChordMm}
                unit="mm"
                min={6}
                max={40}
                step={0.5}
                decimals={1}
                onChange={(v) => onUpdate({ rootChordMm: v })}
              />

              <SliderRow
                label="Kembangan Hujung (Taper)"
                value={params.taperRatio}
                unit="×"
                min={0.6}
                max={1.8}
                step={0.05}
                decimals={2}
                onChange={(v) => onUpdate({ taperRatio: v })}
              />

              <SliderRow
                label="Kembung Tengah (Mid-Bulge)"
                value={params.midBulge}
                unit="×"
                min={0.0}
                max={0.5}
                step={0.02}
                decimals={2}
                onChange={(v) => onUpdate({ midBulge: v })}
              />

              <div className="space-y-1">
                <span className="text-[11px] text-slate-600">Mod Lengkungan Sweep</span>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'straight', label: 'Lurus' },
                      { id: 'forward', label: 'Sabit' },
                      { id: 'progressive', label: 'Progresif' },
                    ] as { id: SweepMode; label: string }[]
                  ).map((m) => (
                    <button
                      key={m.id}
                      onClick={() => onUpdate({ sweepMode: m.id })}
                      className={`rounded-md border py-1 text-[10.5px] font-semibold transition-all ${
                        params.sweepMode === m.id
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {params.sweepMode !== 'straight' && (
                <SliderRow
                  label="Amplitud Sweep (+Fwd / -Bwd)"
                  value={params.sweepMm}
                  unit="mm"
                  min={-25}
                  max={25}
                  step={0.5}
                  decimals={1}
                  onChange={(v) => onUpdate({ sweepMm: v })}
                />
              )}

              <SliderRow
                label="Camber Pangkal"
                value={params.camberRootPct}
                unit="%"
                min={2.0}
                max={14.0}
                step={0.5}
                decimals={1}
                onChange={(v) =>
                  onUpdate({
                    camberRootPct: v,
                    camberTipPct: Number(Math.max(2, v * 0.65).toFixed(1)),
                  })
                }
              />

              <SliderRow
                label="Ketebalan Aerofoil Pangkal"
                value={params.thickRootPct}
                unit="%"
                min={3.0}
                max={14.0}
                step={0.5}
                decimals={1}
                onChange={(v) =>
                  onUpdate({
                    thickRootPct: v,
                    thickTipPct: Number(Math.max(2.5, v * 0.6).toFixed(1)),
                  })
                }
              />
            </section>
          </>
        )}

        {/* ================= TAB 3: HEAT SOURCE & OPERATING RPM ================= */}
        {activeTab === 'thermal' && (
          <>
            <section className="space-y-2.5 rounded-xl border border-blue-100 bg-blue-50/40 p-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-blue-950">Titik Operasi Kipas (Ujian)</h2>
                <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                  Hukum Afiniti
                </span>
              </div>

              <SliderRow
                label="Kelajuan Operasi (RPM)"
                value={params.rpm}
                unit="RPM"
                min={600}
                max={8000}
                step={100}
                hint="Menguji bilah fizikal tetap pada pelbagai kelajuan (Q ∝ N, ΔP ∝ N², P ∝ N³)."
                onChange={(v) => onUpdate({ rpm: v })}
              />

              <div className="grid grid-cols-3 gap-1 pt-0.5">
                {[1200, 2400, 3800].map((rVal) => (
                  <button
                    key={rVal}
                    onClick={() => onUpdate({ rpm: rVal })}
                    className={`rounded-md border py-1 text-[10px] font-semibold ${
                      params.rpm === rVal
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {rVal} RPM
                  </button>
                ))}
              </div>
            </section>

            <section className="space-y-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <h2 className="text-xs font-bold text-slate-800">Sumber Haba (Chip / Die)</h2>

              <SliderRow
                label="Kuasa Haba Cip (TDP)"
                value={params.tdpWatts}
                unit="W"
                min={10}
                max={250}
                step={5}
                onChange={(v) => onUpdate({ tdpWatts: v })}
              />

              <SliderRow
                label="Saiz Die Cip (W_die × L_die)"
                value={params.dieSizeMm}
                unit="mm"
                min={10}
                max={45}
                step={1}
                hint="Die kecil (14–18mm) menaikkan fluks haba & rintangan penyebaran (Lee-Song-Au)."
                onChange={(v) => onUpdate({ dieSizeMm: v })}
              />

              <SliderRow
                label="Suhu Udara Ambien"
                value={params.ambientTempC}
                unit="°C"
                min={15}
                max={50}
                step={1}
                onChange={(v) => onUpdate({ ambientTempC: v })}
              />

              <SliderRow
                label="Had Suhu Simpang Selamat (Tj,max)"
                value={params.tMaxJunctionC}
                unit="°C"
                min={70}
                max={105}
                step={5}
                onChange={(v) => onUpdate({ tMaxJunctionC: v })}
              />
            </section>

            <section className="space-y-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <h2 className="text-xs font-bold text-slate-800">
                Antara Muka Terma (TIM / Contact Resistance)
              </h2>

              <div className="grid grid-cols-2 gap-1.5">
                {(['paste-std', 'paste-high', 'liquid-metal', 'silicone-pad'] as TimId[]).map(
                  (tId) => {
                    const t = TIM_OPTIONS[tId];
                    return (
                      <button
                        key={tId}
                        onClick={() => onUpdate({ timId: tId, timResistance: t.rTim })}
                        className={`rounded-lg border px-2 py-1.5 text-left transition-all ${
                          params.timId === tId
                            ? 'border-blue-500 bg-blue-50 text-blue-800 shadow-sm'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div className="text-[10.5px] font-bold">{t.shortName}</div>
                        <div className="text-[9px] text-slate-500">{t.rTim.toFixed(3)} °C/W</div>
                      </button>
                    );
                  }
                )}
              </div>

              <SliderRow
                label="Rintangan TIM (R_TIM)"
                value={params.timResistance}
                unit="°C/W"
                min={0.01}
                max={0.35}
                step={0.01}
                decimals={2}
                hint={TIM_OPTIONS[params.timId].note}
                onChange={(v) => onUpdate({ timId: 'custom', timResistance: v })}
              />
            </section>
          </>
        )}

        {/* ================= TAB 4: KUNCI (A) + PARADOX + CHALLENGES ================= */}
        {activeTab === 'compare' && (
          <>
            {/* Perbandingan Kunci (A) */}
            <section className="space-y-2.5 rounded-xl border border-purple-200/80 bg-purple-50/40 p-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-xs font-bold text-purple-950">
                  <Lock className="h-3.5 w-3.5 text-purple-600" />
                  Perbandingan Kunci (A) vs Semasa (B)
                </h2>
              </div>

              {refA ? (
                <div className="space-y-2">
                  <div className="rounded-lg border border-purple-200 bg-white p-2 text-[10.5px]">
                    <div className="font-bold text-purple-800">{refA.result.configCode}</div>
                    <div className="mt-0.5 text-slate-600">
                      Tj {refA.result.junctionTempC.toFixed(1)}°C · {refA.result.opFlowCFM.toFixed(1)} CFM ·{' '}
                      {refA.result.massGrams.toFixed(0)}g · ~{refA.result.noiseDbA.toFixed(0)} dBA
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      onClick={onLockA}
                      className="rounded-lg bg-purple-600 py-1.5 text-[10.5px] font-semibold text-white hover:bg-purple-700"
                    >
                      Kunci Baru
                    </button>
                    <button
                      onClick={onRestoreA}
                      className="flex items-center justify-center gap-1 rounded-lg border border-purple-200 bg-white py-1.5 text-[10.5px] font-semibold text-purple-700 hover:bg-purple-50"
                    >
                      <RotateCcw className="h-3 w-3" /> Pulih A
                    </button>
                    <button
                      onClick={onClearA}
                      className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white py-1.5 text-[10.5px] font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      <Trash2 className="h-3 w-3" /> Padam
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-[10.5px] leading-snug text-purple-900/80">
                    Kunci reka bentuk asas sebagai <strong>Rujukan (A)</strong> untuk melihat garisan tindanan ungu putus-putus &amp; nilai delta (Δ) apabila anda menguji perubahan bahan, sirip, atau paradoks.
                  </p>
                  <button
                    onClick={onLockA}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-purple-600 py-2 text-xs font-semibold text-white shadow-sm hover:bg-purple-700"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    Kunci Reka Bentuk Semasa sebagai (A)
                  </button>
                </div>
              )}
            </section>

            {/* 4 Senario Paradoks SWFS */}
            <section className="space-y-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <h2 className="text-xs font-bold text-slate-800">
                Senario Paradoks Fizik (Untuk Ujian SWFS)
              </h2>
              <div className="space-y-2">
                {PARADOX_SCENARIOS.map((sc) => (
                  <div
                    key={sc.id}
                    className="rounded-xl border border-slate-200 bg-white p-2.5 transition hover:border-blue-300"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-[11px] font-bold text-slate-900">{sc.title}</div>
                      <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                        {sc.badge}
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] leading-snug text-slate-600">{sc.lesson}</p>
                    <button
                      onClick={() => onLoadParadox(sc.id)}
                      className="mt-2 w-full rounded-lg border border-blue-200 bg-blue-50 py-1 text-[10.5px] font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      Muatkan Senario Paradoks Ini →
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {/* 3 Cabaran Mini P&P */}
            <section className="space-y-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <h2 className="text-xs font-bold text-slate-800">Cabaran Mini Reka Bentuk P&amp;P</h2>
              <div className="space-y-1.5">
                {MINI_CHALLENGES.map((ch) => {
                  const passed = ch.check(params, result);
                  return (
                    <div
                      key={ch.id}
                      className={`flex items-start gap-2 rounded-lg border p-2 ${
                        passed
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      {passed ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      ) : (
                        <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-300" />
                      )}
                      <div>
                        <div className="text-[10.5px] font-bold leading-tight">{ch.title}</div>
                        <div className="text-[9.5px] opacity-80">{ch.goalText}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
