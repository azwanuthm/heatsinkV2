# Studio CAD Heatsink Profil Slim & Kipas Embedded

Aplikasi web CAD 3D interaktif dan enjin analisis termal-bendalir bersepadu untuk mereka bentuk **heatsink profil slim dengan kipas paksi terbenam (*embedded fan*)** — sesuai untuk pelayan 1U, sistem Mini-ITX/SFF, dan penyejuk cipset.

## Ciri-Ciri Utama
- **Dual-Topologi Geometri 3D (Three.js):**
  - **Segi Empat Terpotong (*Square Pocket*):** Sirip selari aluminium dengan poket bulat terpotong secara parametrik, lubang skru 4 penjuru, tapak hab motor, dan alur kabel.
  - **Sirip Jejari (*Radial Fin*):** Sirip tersusun mengelilingi poket kipas dengan tapak bulat dan kaki *push-pin*.
- **Rotor Kipas Paksi NACA 4412:** Penjanaan bilah 3D *lofted* dengan mod *Auto-Twist (Free Vortex)*, nisbah tirus (*taper*), dan sapuan sabit (*sweep*).
- **Enjin Fizik Termal-Bendalir Bersepadu (*Coupled Solver*):** Memadankan Lengkung P-Q Kipas dengan Lengkung Rintangan Sirip untuk mendapatkan **Titik Operasi Sebenar ($Q_{op}, \Delta P_{op}$)**, rintangan terma ($R_{th}$), dan anggaran suhu simpang ($T_j$).
- **Mod Pemeriksaan Visual:** Kamera pantas (`Isometrik | Depan | Sisi | Atas`), **Keratan Rentas (*Section View*)**, **Mod Meletup (*Exploded View*)**, putaran kipas, dan visualisasi garis aliran udara.
- **Eksport CAD Sedia CFD:** Eksport **`.STEP` Multi-Body** (OpenCascade/Replicad) dan **`.STL`** (Heatsink & Rotor berasingan) dalam unit milimeter untuk SolidWorks Flow Simulation.

## Cara Menjalankan Secara Tempatan

```bash
# 1. Pasang pakej
npm install

# 2. Jalankan pelayan pembangunan
npm run dev

# 3. Bina versi produksi (untuk Vercel / Netlify / GitHub Pages)
npm run build
```

## Struktur Projek
```text
src/
├── config/slimPresets.ts      # Pratetap industri profil slim & sifat bahan
├── core/
│   ├── types.ts               # Skema parameter & hasil analisis
│   ├── fanPhysics.ts          # Aerodinamik bilah NACA 4412 & lengkung P-Q kipas
│   ├── coupledPhysics.ts      # Enjin gabungan rintangan sirip + termal
│   ├── geometryBuilder.ts     # Penjana mesh 3D Heatsink & Rotor
│   └── cadExporter.ts         # Eksport STEP (Multi-Body) & STL
└── components/
    ├── Viewport3D.tsx         # Kanvas 3D studio cerah + keratan rentas
    ├── TopCameraBar.tsx       # Bar kamera & mod pemeriksaan visual
    ├── ControlPanel.tsx       # Panel kawalan kiri (4 seksyen)
    └── AnalysisPanel.tsx      # Panel analisis kanan (Aerodinamik + Termal P-Q)
```
