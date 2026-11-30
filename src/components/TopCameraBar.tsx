import { CameraView } from '../core/types';
import { Fan, Layers, Scissors, Wind } from 'lucide-react';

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
}: Props) {
  return (
    <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-full border border-slate-200/90 bg-white/90 px-2.5 py-1.5 shadow-md backdrop-blur-md">
      {/* Kawalan Kamera */}
      <div className="flex items-center gap-0.5">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            onClick={() => onSelectView(v.id)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-all ${
              activeView === v.id
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {v.label}
          </button>
        ))}
      </div>

      <div className="mx-1 h-4 w-px bg-slate-200" />

      {/* Mod Pemeriksaan Visual */}
      <div className="flex items-center gap-1">
        <button
          onClick={onToggleSpin}
          title="Putar / Hentikan Rotor Kipas"
          className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all ${
            isSpinning
              ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-200'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Fan className={`h-3.5 w-3.5 ${isSpinning ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Putar</span>
        </button>

        <button
          onClick={onToggleSection}
          title="Keratan Rentas (Periksa Kelegaan Poket)"
          className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all ${
            isSectionView
              ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Scissors className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Keratan</span>
        </button>

        <button
          onClick={onToggleExplode}
          title="Mod Meletup (Asingkan Rotor, Heatsink & Cip)"
          className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all ${
            isExploded
              ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Meletup</span>
        </button>

        <button
          onClick={onToggleAirflow}
          title="Papar Garis Aliran Udara"
          className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all ${
            showAirflow
              ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Wind className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Aliran</span>
        </button>
      </div>
    </div>
  );
}
