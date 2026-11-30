import { useMemo, useRef, useState } from 'react';
import AnalysisPanel from './components/AnalysisPanel';
import ControlPanel from './components/ControlPanel';
import TopCameraBar from './components/TopCameraBar';
import Viewport3D, { Viewport3DHandle } from './components/Viewport3D';
import { SLIM_PRESETS } from './config/slimPresets';
import { exportMultiBodySTEP } from './core/cadExporter';
import { solveCoupledSystem } from './core/coupledPhysics';
import { CameraView, SlimCoolerParams } from './core/types';

/**
 * Menguatkuasakan kekangan parametrik supaya poket kipas dan ketinggian rotor
 * sentiasa sah di dalam envelop heatsink profil slim.
 */
function enforceConstraints(next: SlimCoolerParams): SlimCoolerParams {
  const safe = { ...next };

  // 1. Pastikan tapak tidak melebihi ketinggian keseluruhan
  safe.baseThicknessMm = Math.min(safe.baseThicknessMm, safe.totalHeightMm - 6);

  // 2. Pastikan jejari poket kipas sentiasa muat di dalam lebar/panjang tapak
  const minFootprint =
    safe.topology === 'radial'
      ? safe.baseWidthMm
      : Math.min(safe.baseWidthMm, safe.baseLengthMm);
  const ringExtra = safe.barrierRing ? 1.5 : 0;
  const maxAllowedSpan = Math.max(
    8,
    minFootprint / 2 - safe.hubRadiusMm - safe.tipClearanceMm - ringExtra - 4
  );
  if (safe.bladeSpanMm > maxAllowedSpan) {
    safe.bladeSpanMm = Number(maxAllowedSpan.toFixed(1));
  }

  // 3. Pastikan ketinggian rotor tidak melepasi tinggi sirip
  const finH = Math.max(6, safe.totalHeightMm - safe.baseThicknessMm);
  if (safe.rotorHeightMm > finH - 1) {
    safe.rotorHeightMm = Math.max(6, Math.floor(finH - 1));
  }

  return safe;
}

export default function App() {
  const [params, setParams] = useState<SlimCoolerParams>(SLIM_PRESETS[0].params);
  const [activeView, setActiveView] = useState<CameraView>('isometric');
  const [isSpinning, setIsSpinning] = useState<boolean>(true);
  const [isSectionView, setIsSectionView] = useState<boolean>(false);
  const [isExploded, setIsExploded] = useState<boolean>(false);
  const [showAirflow, setShowAirflow] = useState<boolean>(false);
  const [isExportingStep, setIsExportingStep] = useState<boolean>(false);

  const viewportRef = useRef<Viewport3DHandle>(null);

  const result = useMemo(() => solveCoupledSystem(params), [params]);

  const handleUpdate = (patch: Partial<SlimCoolerParams>) => {
    setParams((prev) => enforceConstraints({ ...prev, ...patch }));
  };

  const handleSelectPreset = (presetId: string) => {
    const found = SLIM_PRESETS.find((p) => p.id === presetId);
    if (found) {
      setParams(enforceConstraints(found.params));
    }
  };

  const handleSelectView = (view: CameraView) => {
    setActiveView(view);
    viewportRef.current?.setCameraView(view);
  };

  const handleExportSTEP = async () => {
    try {
      setIsExportingStep(true);
      await exportMultiBodySTEP(params);
    } catch (err) {
      console.error('Ralat eksport STEP:', err);
      alert(
        'Gagal menjana fail .STEP (WASM). Anda masih boleh menggunakan butang STL Heatsink & STL Rotor yang berfungsi serta-merta.'
      );
    } finally {
      setIsExportingStep(false);
    }
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#f8fafc]">
      {/* Kanvas 3D Skrin Penuh */}
      <Viewport3D
        ref={viewportRef}
        params={params}
        result={result}
        isSpinning={isSpinning}
        isSectionView={isSectionView}
        isExploded={isExploded}
        showAirflow={showAirflow}
      />

      {/* Lapisan Overlay UI Terapung (Tema axialfan.jpg) */}
      <div className="pointer-events-none absolute inset-0 flex justify-between p-4">
        {/* Panel Kawalan Kiri */}
        <div className="h-full">
          <ControlPanel
            params={params}
            result={result}
            onUpdate={handleUpdate}
            onSelectPreset={handleSelectPreset}
            onExportSTEP={handleExportSTEP}
            onExportHeatsinkSTL={() => viewportRef.current?.exportHeatsinkSTL()}
            onExportRotorSTL={() => viewportRef.current?.exportRotorSTL()}
            isExportingStep={isExportingStep}
          />
        </div>

        {/* Bar Kamera Atas Tengah */}
        <div className="flex flex-col items-center">
          <TopCameraBar
            activeView={activeView}
            onSelectView={handleSelectView}
            isSpinning={isSpinning}
            onToggleSpin={() => setIsSpinning((s) => !s)}
            isSectionView={isSectionView}
            onToggleSection={() => setIsSectionView((s) => !s)}
            isExploded={isExploded}
            onToggleExplode={() => setIsExploded((e) => !e)}
            showAirflow={showAirflow}
            onToggleAirflow={() => setShowAirflow((a) => !a)}
          />
        </div>

        {/* Panel Analisis Kanan */}
        <div className="flex flex-col items-end">
          <AnalysisPanel params={params} result={result} />
        </div>
      </div>

      {/* Petunjuk Ringkas Bawah Tengah */}
      <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-slate-200/80 bg-white/80 px-3 py-1 text-[10.5px] font-medium text-slate-500 shadow-sm backdrop-blur-sm">
        Seret untuk putar · Tatal untuk zum · {params.topology === 'radial' ? 'Radial' : 'Segi Empat Poket'} · ØKipas {result.fan.fanDiameterMm.toFixed(0)}mm / Envelop {params.totalHeightMm}mm
      </div>
    </div>
  );
}
