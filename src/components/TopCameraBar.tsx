import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Box,
  ChevronDown,
  CircleDot,
  Download,
  Fan,
  FileSpreadsheet,
  FileText,
  Flame,
  Layers,
  Loader2,
  Lock,
  Scissors,
  Unlock,
  Wind,
} from 'lucide-react';
import { CadExportMode, CameraView, CoupledThermalResult } from '../core/types';

interface Props {
  activeView: CameraView;
  onSelectView: (v: CameraView) => void;
  isSpinning: boolean;
  onToggleSpin: () => void;
  isSectionView: boolean;
  onToggleSection: () => void;
  isExploded: boolean;
  onToggleExplode: () => void;
  showAirflow: boolean;
  onToggleAirflow: () => void;
  showHeatmap: boolean;
  onToggleHeatmap: () => void;
  showRotatingRegion: boolean;
  onToggleRotatingRegion: () => void;
  hasReferenceA: boolean;
  onToggleLockA: () => void;
  onExportReport: () => void;
  onExportSTEP: (mode: CadExportMode) => void;
  onExportHeatsinkSTL: () => void;
  onExportRotorSTL: () => void;
  onExportCSV: () => void;
  onOpenGuide: () => void;
  isExportingStep: boolean;
  result: CoupledThermalResult;
}

const VIEWS: { id: CameraView; label: string }[] = [
  { id: 'isometric', label: 'Isometrik' },
  { id: 'front', label: 'Depan' },
  { id: 'side', label: 'Sisi' },
  { id: 'top', label: 'Atas' },
];

export default function TopCameraBar({
  activeView,
  onSelectView,
  isSpinning,
  onToggleSpin,
  isSectionView,
  onToggleSection,
  isExploded,
  onToggleExplode,
  showAirflow,
  onToggleAirflow,
  showHeatmap,
  onToggleHeatmap,
  showRotatingRegion,
  onToggleRotatingRegion,
  hasReferenceA,
  onToggleLockA,
  onExportReport,
  onExportSTEP,
  onExportHeatsinkSTL,
  onExportRotorSTL,
  onExportCSV,
  onOpenGuide,
  isExportingStep,
  result,
}: Props) {
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, []);

  const statusPillClass =
    result.globalStatus === 'optimum'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : result.globalStatus === 'warning'
      ? 'border-amber-200 bg-amber-50 text-amber-800'
      : 'border-red-200 bg-red-50 text-red-700';

  const statusDotClass =
    result.globalStatus === 'optimum'
      ? 'bg-emerald-500'
      : result.globalStatus === 'warning'
      ? 'bg-amber-500'
      : 'bg-red-500';

  return (
    <div className="pointer-events-auto flex flex-col items-center gap-1.5">
      {/* Baris 1: Kamera + Pemeriksaan + Kunci (A) + Laporan + Menu Eksport + Panduan */}
      <div className="flex flex-wrap items-center justify-center gap-1 rounded-full border border-slate-200/90 bg-white/92 px-2.5 py-1.5 shadow-md backdrop-blur-md">
        <div className="flex items-center gap-0.5">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              onClick={() => onSelectView(v.id)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-all ${
                activeView === v.id
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>

        <div className="mx-0.5 h-4 w-px bg-slate-200" />

        <div className="flex items-center gap-0.5">
          <button
            onClick={onToggleSpin}
            title="Putar / Hentikan Rotor"
            className={`flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium transition-all ${
              isSpinning
                ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-200'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Fan className={`h-3.5 w-3.5 ${isSpinning ? 'animate-spin' : ''}`} />
            <span className="hidden xl:inline">Putar</span>
          </button>

          <button
            onClick={onToggleSection}
            title="Keratan Rentas (Section View)"
            className={`flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium transition-all ${
              isSectionView
                ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Scissors className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Keratan</span>
          </button>

          <button
            onClick={onToggleExplode}
            title="Mod Meletup (Exploded View)"
            className={`flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium transition-all ${
              isExploded
                ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Meletup</span>
          </button>
        </div>

        <div className="mx-0.5 h-4 w-px bg-slate-200" />

        {/* Kunci (A) */}
        <button
          onClick={onToggleLockA}
          title={
            hasReferenceA
              ? 'Rujukan A Dikunci — Klik untuk Padam Rujukan A'
              : 'Kunci Reka Bentuk Semasa sebagai Rujukan (A)'
          }
          className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all ${
            hasReferenceA
              ? 'bg-purple-600 text-white shadow-sm hover:bg-purple-700'
              : 'bg-purple-50 text-purple-700 ring-1 ring-purple-200 hover:bg-purple-100'
          }`}
        >
          {hasReferenceA ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
          <span>{hasReferenceA ? 'A Dikunci' : 'Kunci (A)'}</span>
        </button>

        {/* Laporan .HTML */}
        <button
          onClick={onExportReport}
          title="Muat Turun Laporan Perbandingan .HTML Luar Talian"
          className="flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-slate-800"
        >
          <FileText className="h-3 w-3" />
          <span>Laporan .HTML</span>
        </button>

        {/* Menu Dropdown Eksport CAD & Data */}
        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setExportMenuOpen((o) => !o)}
            disabled={isExportingStep}
            className="flex items-center gap-1 rounded-full bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
          >
            {isExportingStep ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Download className="h-3 w-3" />
            )}
            <span>{isExportingStep ? 'Menjana...' : 'Eksport'}</span>
            <ChevronDown className="h-3 w-3" />
          </button>

          {exportMenuOpen && (
            <div className="absolute right-0 top-9 z-50 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
              <button
                onClick={() => {
                  setExportMenuOpen(false);
                  onExportSTEP('step-cfd');
                }}
                className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-blue-50"
              >
                <CircleDot className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-600" />
                <div>
                  <div className="text-[11px] font-bold text-slate-900">
                    .STEP CFD (4-Jasad SWFS)
                  </div>
                  <div className="text-[9.5px] text-slate-500">
                    Heatsink + Rotor + Die + Rotating_Region
                  </div>
                </div>
              </button>

              <button
                onClick={() => {
                  setExportMenuOpen(false);
                  onExportSTEP('step-multibody');
                }}
                className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-slate-50"
              >
                <Box className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                <div>
                  <div className="text-[11px] font-semibold text-slate-800">
                    .STEP Multi-Body (3-Jasad)
                  </div>
                  <div className="text-[9.5px] text-slate-500">
                    Heatsink + Rotor NURBS + Cip Die (mm)
                  </div>
                </div>
              </button>

              <div className="my-1 h-px bg-slate-100" />

              <button
                onClick={() => {
                  setExportMenuOpen(false);
                  onExportHeatsinkSTL();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <Box className="h-3.5 w-3.5 text-slate-400" />
                .STL Badan Heatsink (3D Print)
              </button>

              <button
                onClick={() => {
                  setExportMenuOpen(false);
                  onExportRotorSTL();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <Fan className="h-3.5 w-3.5 text-slate-400" />
                .STL Rotor Kipas (3D Print)
              </button>

              <button
                onClick={() => {
                  setExportMenuOpen(false);
                  onExportCSV();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                .CSV Jadual Lengkung P-Q &amp; Stesen
              </button>
            </div>
          )}
        </div>

        {/* Panduan SWFS */}
        <button
          onClick={onOpenGuide}
          title="Panduan Persediaan SolidWorks Flow Simulation"
          className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Panduan</span>
        </button>
      </div>

      {/* Baris 2: Lapisan Visual 3D + Lencana Status Global Tunggal */}
      <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-slate-200/80 bg-white/88 px-2.5 py-1 shadow-sm backdrop-blur-md">
        <button
          onClick={onToggleAirflow}
          className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold transition-all ${
            showAirflow
              ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
              : 'text-slate-500 hover:bg-slate-100'
          }`}
        >
          <Wind className="h-3 w-3" />
          Aliran Udara
        </button>

        <button
          onClick={onToggleHeatmap}
          title="Papar taburan suhu permukaan 3D dari pusat cip ke hujung sirip"
          className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold transition-all ${
            showHeatmap
              ? 'bg-red-50 text-red-700 ring-1 ring-red-200'
              : 'text-slate-500 hover:bg-slate-100'
          }`}
        >
          <Flame className="h-3 w-3" />
          Peta Haba 3D
        </button>

        <button
          onClick={onToggleRotatingRegion}
          title="Papar silinder domain Rotating_Region untuk SWFS"
          className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold transition-all ${
            showRotatingRegion
              ? 'bg-cyan-50 text-cyan-700 ring-1 ring-cyan-200'
              : 'text-slate-500 hover:bg-slate-100'
          }`}
        >
          <CircleDot className="h-3 w-3" />
          Rotating Region
        </button>

        <div className="mx-0.5 h-3.5 w-px bg-slate-200" />

        {/* Lencana Status Global Tunggal */}
        <div
          className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${statusPillClass}`}
        >
          <span className={`h-2 w-2 rounded-full ${statusDotClass}`} />
          <span>{result.globalBadgeText}</span>
        </div>
      </div>
    </div>
  );
}
