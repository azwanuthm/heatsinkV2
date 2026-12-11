import { useEffect, useMemo, useRef, useState } from 'react';
import AnalysisPanel from './components/AnalysisPanel';
import ControlPanel from './components/ControlPanel';
import GuideModal from './components/GuideModal';
import TopCameraBar from './components/TopCameraBar';
import Viewport3D, { Viewport3DHandle } from './components/Viewport3D';
import { PARADOX_SCENARIOS, SLIM_PRESETS } from './config/slimPresets';
import { exportAnalysisCSV, exportSTEPViaWorker } from './core/cadExporter';
import { solveCoupledSystem } from './core/coupledPhysics';
import { exportOfflineHTMLReport } from './core/reportExporter';
import {
  CadExportMode,
  CameraView,
  ReferenceSnapshot,
  SlimCoolerParams,
  StudioTab,
} from './core/types';

/**
 * Menguatkuasakan kekangan parametrik supaya poket kipas, ketinggian rotor,
 * dan saiz die sentiasa sah secara fizikal.
 */
function enforceConstraints(next: SlimCoolerParams): SlimCoolerParams {
  const safe = { ...next };

  safe.baseThicknessMm = Math.min(safe.baseThicknessMm, safe.totalHeightMm - 6);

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

  const finH = Math.max(6, safe.totalHeightMm - safe.baseThicknessMm);
  if (safe.rotorHeightMm > finH - 1) {
    safe.rotorHeightMm = Math.max(6, Math.floor(finH - 1));
  }

  safe.dieSizeMm = Math.min(safe.dieSizeMm, Math.floor(minFootprint * 0.75));
  return safe;
}

export default function App() {
  const [params, setParams] = useState<SlimCoolerParams>(SLIM_PRESETS[0].params);
  const [isCustomPreset, setIsCustomPreset] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<StudioTab>('heatsink');
  const [activeView, setActiveView] = useState<CameraView>('isometric');

  const [isSpinning, setIsSpinning] = useState<boolean>(true);
  const [isSectionView, setIsSectionView] = useState<boolean>(false);
  const [isExploded, setIsExploded] = useState<boolean>(false);
  const [showAirflow, setShowAirflow] = useState<boolean>(false);
  const [showHeatmap, setShowHeatmap] = useState<boolean>(false);
  const [showRotatingRegion, setShowRotatingRegion] = useState<boolean>(false);

  const [refA, setRefA] = useState<ReferenceSnapshot | null>(null);
  const [isWidescreen, setIsWidescreen] = useState<boolean>(false);
  const [isGuideOpen, setIsGuideOpen] = useState<boolean>(false);

  const [isExportingStep, setIsExportingStep] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<string>('');

  const viewportRef = useRef<Viewport3DHandle>(null);

  const result = useMemo(() => solveCoupledSystem(params), [params]);

  // Pintasan papan kekunci Esc untuk tutup Layar Lebar atau Modal Panduan
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsWidescreen(false);
        setIsGuideOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleUpdate = (patch: Partial<SlimCoolerParams>) => {
    setIsCustomPreset(true);
    setParams((prev) => enforceConstraints({ ...prev, ...patch }));
  };

  const handleSelectPreset = (presetId: string) => {
    const found = SLIM_PRESETS.find((p) => p.id === presetId);
    if (found) {
      setIsCustomPreset(false);
      setParams(enforceConstraints(found.params));
    }
  };

  const handleLoadParadox = (scenarioId: string) => {
    const found = PARADOX_SCENARIOS.find((s) => s.id === scenarioId);
    if (!found) return;
    // Kunci rujukan A secara automatik jika belum dikunci supaya pelajar nampak perbezaan serta-merta
    if (!refA) {
      setRefA({ label: result.configCode, params: { ...params }, result });
    }
    setIsCustomPreset(true);
    setParams(enforceConstraints(found.params));
    // Aktifkan lapisan visual kontekstual bagi paradoks tertentu
    if (scenarioId === 'spreading-limit') setShowHeatmap(true);
    if (scenarioId === 'choked-fins') setShowAirflow(true);
  };

  const handleLockA = () => {
    setRefA({
      label: result.configCode,
      params: { ...params },
      result,
    });
  };

  const handleToggleLockA = () => {
    if (refA) setRefA(null);
    else handleLockA();
  };

  const handleRestoreA = () => {
    if (!refA) return;
    setParams(enforceConstraints(refA.params));
  };

  const handleSelectView = (view: CameraView) => {
    setActiveView(view);
    viewportRef.current?.setCameraView(view);
  };

  const handleExportSTEP = async (mode: CadExportMode) => {
    try {
      setIsExportingStep(true);
      setExportProgress('Memulakan enjin CAD Web Worker...');
      await exportSTEPViaWorker(mode, params, (msg) => setExportProgress(msg));
    } catch (err) {
      console.error('Ralat eksport STEP:', err);
      alert(
        'Gagal menjana fail .STEP (WASM Worker). Anda masih boleh menggunakan eksport .STL Heatsink & .STL Rotor yang pantas.'
      );
    } finally {
      setIsExportingStep(false);
      setExportProgress('');
    }
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#f8fafc]">
      {/* Kanvas 3D Bright Studio Skrin Penuh */}
      <Viewport3D
        ref={viewportRef}
        params={params}
        result={result}
        isSpinning={isSpinning}
        isSectionView={isSectionView}
        isExploded={isExploded}
        showAirflow={showAirflow}
        showHeatmap={showHeatmap}
        showRotatingRegion={showRotatingRegion}
      />

      {/* Lapisan Overlay UI Terapung */}
      <div className="pointer-events-none absolute inset-0 flex justify-between gap-3 p-4">
        {/* Panel Kawalan 4-Tab Kiri (kekal hidup walaupun Mod Layar Lebar aktif) */}
        <div className="z-50 h-full">
          <ControlPanel
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            params={params}
            result={result}
            isCustomPreset={isCustomPreset}
            refA={refA}
            onUpdate={handleUpdate}
            onSelectPreset={handleSelectPreset}
            onLoadParadox={handleLoadParadox}
            onLockA={handleLockA}
            onClearA={() => setRefA(null)}
            onRestoreA={handleRestoreA}
          />
        </div>

        {/* Bar Terapung Atas Tengah (2 Baris Minimalis) */}
        {!isWidescreen && (
          <div className="z-30 flex flex-col items-center">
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
              showHeatmap={showHeatmap}
              onToggleHeatmap={() => setShowHeatmap((h) => !h)}
              showRotatingRegion={showRotatingRegion}
              onToggleRotatingRegion={() => setShowRotatingRegion((r) => !r)}
              hasReferenceA={Boolean(refA)}
              onToggleLockA={handleToggleLockA}
              onExportReport={() => exportOfflineHTMLReport(params, result, refA)}
              onExportSTEP={handleExportSTEP}
              onExportHeatsinkSTL={() => viewportRef.current?.exportHeatsinkSTL()}
              onExportRotorSTL={() => viewportRef.current?.exportRotorSTL()}
              onExportCSV={() => exportAnalysisCSV(params, result)}
              onOpenGuide={() => setIsGuideOpen(true)}
              isExportingStep={isExportingStep}
              result={result}
            />
          </div>
        )}

        {/* Panel Analisis Kanan / Mod Layar Lebar */}
        <div className="z-30 flex flex-col items-end">
          <AnalysisPanel
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            params={params}
            result={result}
            refA={refA}
            isWidescreen={isWidescreen}
            onToggleWidescreen={() => setIsWidescreen((w) => !w)}
          />
        </div>
      </div>

      {/* Notifikasi Kemajuan Web Worker .STEP */}
      {isExportingStep && exportProgress && (
        <div className="fixed bottom-12 left-1/2 z-50 -translate-x-1/2 rounded-full border border-blue-200 bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-lg">
          {exportProgress}
        </div>
      )}

      {/* Bar Maklumat Ringkas Bawah Tengah */}
      {!isWidescreen && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-slate-200/80 bg-white/85 px-3 py-1 text-[10.5px] font-medium text-slate-500 shadow-sm backdrop-blur-sm">
          Seret putar · Tatal zum · {result.configCode} · Poket Ø{result.fan.pocketDiameterMm.toFixed(1)}mm · Die {params.dieSizeMm}mm
        </div>
      )}

      {/* Modal Panduan SWFS */}
      <GuideModal
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
        params={params}
        result={result}
      />
    </div>
  );
}
