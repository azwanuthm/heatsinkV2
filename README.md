# Studio CAD Heatsink Slim & Kipas Embedded (v4.2)

Aplikasi web Studio CAD 3D dan makmal analisis termal-bendalir bersepadu untuk mereka bentuk **heatsink profil slim dengan kipas paksi terbenam (*embedded fan*)** — dibangunkan khusus untuk pengajaran & pembelajaran (P&P) serta pengesahan simulasi **SolidWorks Flow Simulation (SWFS)**.

## Pembaharuan Utama v4.2 (100% Parameter Aktif & Berciri Trade-Off Fizikal)
- **Fizik 3D *Sweep* Penuh:** Pengiraan sudut sapuan tempatan $\Lambda(r) = \arctan(d(\text{sweep})/dr)$ pada setiap stesen — pembetulan $\cos(\Lambda)$ bagi daya angkatan, anjakan had *stall* peka arah (*Forward* menunda *stall*, *Backward* mempercepat *stall*), pembatalan fasa hingar RSI, dan amaran *sweep* ekstrem ($|\Lambda| > 45^\circ$).
- **Gangguan Kekisi Bilah (*Weinig Cascade Blockage*) & Hingar *Broadband* $B$:** Menghapuskan kesan "menang semua" pada bilangan bilah dan kord ekstrem ($\sigma > 0.85$); bilah terlalu banyak (cth: 15 bilah) kini tercekik, menggunakan lebih kuasa, dan lebih bising.
- **Polar Low-Re Peka Ketebalan & *Camber* Ekstrem:** Ketebalan bilah (`thickRoot/Tip`) menambah seretan bentuk & menjejaskan kecekapan; *camber* $> 9.5\%$ mengalami penalti pemisahan aliran.
- **Fizik Sebenar *Barrier Ring* & Potongan Alur Kabel PWM:** Gelang hujung mengurangkan *bypass* atas (~18%) & hingar pusaran hujung (-1.2 dBA) dengan kos geseran viskos putaran; alur kabel `7 mm` ditolak secara tepat daripada luas & jisim sirip.
- **Amaran *Free-Delivery* Peka Mod:** Hanya menyala apabila $\ge 2$ stesen atau purata $\alpha$ negatif, dengan saranan teks berbeza mengikut **Mod Auto-Twist** vs **Mod Manual**.

## Cara Menjalankan
```bash
npm install
npm run dev
npm run build
```
