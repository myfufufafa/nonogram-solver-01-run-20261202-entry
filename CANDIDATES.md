# CANDIDATES — nonogram-solver-01-run-20261202 (audit QC)

8 kandidat diuji di practice set (kit, drand round 34439915). Semua angka dari
pengukuran lokal (Node v24.22.1) kecuali dinyatakan lain. Skor = jumlah puzzle
practice yang terverifikasi benar dari 10.

## Tabel kandidat

| # | Kandidat | Cara kerja | Hasil practice | Status + alasan |
|---|---|---|---|---|
| 1 | Line-DP + probing DFS (probing di semua node, PROBE_CAP 48, cabang sel paling informatif) | Propagate line-DP sampai fixed point, probing tiap node, branching sel hasil probe | i001–i004 ~ms, i006 177 ms; i005 GAGAL (50k node cap, 162 dtk), i007 GAGAL (200k node cap, 235 dtk) | ELIMINASI — probing satu round di grid besar ~600 ms dan menemukan ~0 sel forced di akar; pohon meledak di puzzle 60+ sisi |
| 2 | Cold BP decimation DFS (BP_ITERS=30, DECIMATE_ROUNDS=50, bpBranch, v1 asli) | BP dari nol tiap node, decimation sel belief >0,9999, branching sel BP paling yakin | i007 SOLVED 24,2 dtk (207 node, work 1.301.607); i005 25 dtk; i008–i010 GAGAL/timeout; total ~200 dtk | ELIMINASI — benar tapi terlalu lambat per node (~116 ms); tidak muat budget 60 dtk untuk 4 puzzle besar |
| 3 | Hybrid probing + uniform-marginal branching (PROBE_CAP=100000, PROBE_ROUNDS=5, margBranch) | Probing penuh tiap node + branching marginal uniform | i005 SOLVED 3,5 dtk (8 node); i007 GAGAL 15,5 dtk (work cap 1 jt, 1.242 node) | ELIMINASI — probing penuh terlalu mahal di grid besar (~345 ms/node); i007–i010 tidak selesai |
| 4 | Warm-start BP decimation DFS (BP_ITERS=6 hangat / 30 dingin, DECIMATE_ROUNDS=5, save/restore pesan R/C per node) | BP dipertahankan antar node (refresh 2–3 iterasi), decimation + bpBranch | i007 SOLVED 5,8 dtk (203 node); i009 SOLVED 10,7 dtk (386 node); i010 SOLVED 13,3 dtk (442 node); i008 GAGAL (14.053 node di cap 4 jt work; 97.793 node / 35,8 dtk di cap 12 jt — tetap gagal) | FINALIS — metode terkuat untuk puzzle besar; satu-satunya yang menyelesaikan i007/i009/i010 dalam budget |
| 5 | Uniform-marginal decimation DFS (decimateUniform: 1 pass marginals/round, fix belief >0,9999/<0,0001) | Decimation murah dari marginal row×col (tanpa iterasi BP); menemukan ekstrem yang BP lewatkan di akar (i008: 20 sel vs BP 0) | i008 GAGAL (229 node di cap 600 rb work; 5.572 node / 29 dtk di cap 8 jt — tetap gagal); node murah (~5 ms) | FINALIS — node termurah + menemukan ekstrem unik; gagal standalone tapi berguna sebagai attempt sebelum BP |
| 6 | Combined decimation DFS (uniform lalu BP di tiap node) | decimateUniform + decimate (BP) per node, branching bpBranch | i008 GAGAL (35.915 node / 27 dtk di cap 8 jt work) | ELIMINASI — tidak meruntuhkan pohon i008; biaya per node lebih tinggi dari K4 tanpa pengurangan node |
| 7 | Plain DFS (branching most-constrained-line, tanpa probing/decimation) | Propagate + branchCell saja | Puzzle besar: i008 1.263 node di cap 1 jt work, GAGAL; tidak pernah menyelesaikan puzzle 60+ sisi | ELIMINASI sebagai metode utama — hanya berguna sebagai fallback diversitas di puzzle kecil |
| 8 | BP cap besar (K4 dengan WORK_ATTEMPT_BP=12 jt) | Sama dengan K4, budget kerja 3× | i008 GAGAL (97.793 node, 35,8 dtk) — pohonnya >100 rb node | ELIMINASI — menaikkan cap tidak menyelesaikan i008; pohon cell-branching-nya terlalu besar |

## Duel pairwise (3 finalis)

Finalis: K1 (probing), K4 (warm BP), K5 (uniform decimation).

- K4 vs K5: K4 menang di puzzle besar (3/4 selesai vs 0/4); K5 menang di biaya per node (~5 ms vs ~21 ms). **K4 menang** — yang menentukan adalah puzzle selesai, bukan biaya node.
- K4 vs K1: K4 menang di puzzle besar (K1 gagal semua 60+ sisi); K1 menang di puzzle kecil (instan, node murah). **Seri per kelas** — tidak ada yang dominan di semua ukuran.
- K5 vs K1: K5 menang di puzzle besar (node murah, menemukan ekstrem); K1 menang di puzzle kecil (probing exact, tanpa risiko fix salah). **Seri per kelas.**

Kesimpulan duel: tidak ada satu metode yang dominan. Pemenangnya adalah
**kombinasi** ketiganya sebagai tangga attempt.

## Pemenang: TANGGA 4-ATTEMPT (K1 + K5 + K4 + K7)

Urutan (size-aware, `big` = W×H > 2500):

1. Attempt 1 — K1 probing DFS (hanya puzzle kecil/menengah; puzzle besar
   melewatinya karena satu probe round ~600 ms dan ~0 forced).
2. Attempt 2 — K5 uniform-marginal decimation DFS (cap 600 rb work —
   murah, dan attempt yang teracuni fix salah akan burn out cepat).
3. Attempt 3 — K4 warm-start BP-decimation DFS (cap 4 jt work).
4. Attempt 4 — K7 plain DFS (hanya puzzle kecil/menengah, fallback).

Hasil akhir practice: **9/10 dalam 47.418 ms** (i001 52 ms, i002 9 ms,
i003 5 ms, i004 4 ms, i005 1.822 ms, i006 491 ms, i007 5.817 ms,
i008 GAGAL 15.196 ms, i009 10.766 ms, i010 13.256 ms). Deterministik:
dua run entrypoint penuh byte-identik. `solveLine` terverifikasi benar
(brute force 3.000 garis acak, 0 mismatch).

## Yang masih kurang (jujur)

- **i008 (60×67) tidak selesai.** Pohon pencariannya >100 rb node di
  semua metode cell-branching yang diuji (BP 97.793 node, uniform 5.572
  node, kombinasi 35.915 node). Akarnya sangat under-constrained:
  tiap garis punya ≥74.613 placement, jadi line-placement branching
  tidak bisa terpicu di akar. Ide terkuat yang BELUM diimplementasi:
  line-placement branching hibrida (branching placement garis bila
  jumlah placement ≤32, jauh di dalam pohon) — butuh implementasi +
  pengujian yang tidak muat di sesi build ini tanpa risiko regresi
  pada 9 puzzle yang sudah selesai.
- **Ukuran entry 39.054 byte** (main.ts) — di atas target 15 KB di
  BRIEF.md §F, karena 4 attempt + BP + probing. Ukuran hanya menjadi
  tie-break bila skor 1.000.000; di 900.000 ia tidak menentukan apa-apa.
- **Margin waktu 12,6 detik** dari budget 60 detik. Bila final set
  (fresh draw, drand round 34527612) mengandung 2 puzzle sekeras i008,
  skor bisa turun ke 800.000; bila tidak mengandung satu pun, skor
  bisa 1.000.000.
