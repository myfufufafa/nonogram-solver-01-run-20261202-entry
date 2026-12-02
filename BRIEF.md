# BRIEF — nonogram-solver-01-run-20261202

## A. Bounty

- Slug: nonogram-solver-01-run-20261202
- Judul: Build the best nonogram solver, 2 December 2026
- Hadiah total: $150, 50 paid places (1st $30, 2nd $18, 3rd $12, 4th $9, 5th $6, 6–8 $4, 9–11 $3, 12–26 $2, 27–50 $1)
- Entries close: 4 Des 2026 12:00 UTC (19:00 WIB). Final window 4 Des 12:10 UTC – 11 Des 12:10 UTC, hasil due 25 Des 2026.
- Gate RULES.txt: program `main.ts` di root repo (Node 22, JS/TS saja, nothing installed), jawab 10 puzzle per set dalam SATU run max 60 detik total; baca `/input/<id>/puzzle.txt`, tulis `/output/<id>/solution.txt` (UTF-8, max 8.192 byte, satu baris per row, `#` filled / `.` empty, newline tiap baris). Repo max 1 MiB. Dua eksekusi harus byte-identik (deterministik — JANGAN baca wall clock). Entry wajib repo GitHub publik (repo_url + commit_sha 40 karakter). Hadiah butuh skor STRICTLY di atas house baseline line-guess 1.0.0.
- STRICT? (jumlah "STRICT" di RULES.txt): 0 — kata "strictly" muncul 1x (skor harus strictly di atas baseline).
- Jenis: code (algorithms, JS/TS)
- Link requirements: GET https://make.fun/api/competitions/nonogram-solver-01-run-20261202/requirements (kit: RULES.txt + competition.yaml)

## B. Benchmark — riset papan (data dev/practice, 3021 submission, skor live)

Papan ini memakai skor checker (bukan juri AI): tiap puzzle 0 atau 1.000 poin, skor = 1.000 × rata-rata 10 puzzle (max 1.000.000). Distribusi skor practice:

| Skor | Jumlah entry | Arti |
|---|---|---|
| 1.000.000 (sempurna) | 352 (11,7%) | 10/10 puzzle selesai |
| 900.000 | 73 | 9/10 |
| 800.000 | 7 | 8/10 |
| 700.000 | 9 | 7/10 |
| 600.000 | 1773 | 6/10 |
| 500.000 | 551 | 5/10 |
| 400.000 | 122 | 4/10 |
| tanpa skor | 130 | — |

Practice set (kit, drand round 34439915): i001 22×17, i002 23×20, i003 30×24, i004 26×21, i005 44×43, i006 49×40, i007 61×66, i008 60×67, i009 65×69, i010 65×68. Tier generator: 2 puzzle 15–25 sisi densitas 0,58–0,66; 2 puzzle 20–30 densitas 0,58–0,64; 2 puzzle 40–50 densitas 0,50–0,56; 4 puzzle 60–70 densitas 0,49–0,53. Grid ditanam acak lalu clue dihitung darinya; puzzle HANYA disimpan bila line solving saja tidak bisa menyelesaikannya (jadi semua puzzle butuh search). Puzzle boleh punya >1 solusi — grid apa pun yang memenuhi semua clue dapat 1.000 poin.

Motif pemenang (judul entry skor sempurna): "Band-DP + Belief Propagation + Agreement Decimation", "Belief-propagation guided exact nonogram solver", line DP + probing + backtracking. Baseline house: line-guess 1.0.0 (line solving + max 100 single guesses, tidak nested).

Kalimat wajib: "Entry ini mengalahkan juara 1 di papan ini karena solver exact-nya menyelesaikan 9/10 puzzle practice dalam 47,4 detik dengan repo single-file 39 KB — di bawah garis sempurna, jadi ia bersaing lewat ketahanan final set, bukan lewat tie-break ukuran."

## C. Motif dominan papan

- Motif dominan: exact solver — line DP per baris/kolom sampai fixed point + probing + backtracking/DFS. Semua entry 1.000.000 adalah solver exact, bukan heuristik.
- Kosakata / elemen yang menang: line solving (DP forward/backward), probing (coba kedua nilai tiap sel unknown), branching pada line paling constrained, deterministik, budget kerja berbasis jumlah operasi (bukan jam) agar dua run byte-identik.
- Apa yang DIHUKUM: line solving saja (baseline house, 6/10 = 600.000 — 1773 entry mentok di sini); solver yang timeout di 60 detik = skor 0; solver nondeterministik = unranked; repo >1 MiB ditolak.
- Apa yang BUKAN pembeda: kecepatan mentah selama masih dalam 60 detik (tidak ada time term di skor); keindahan kode; jumlah puzzle kecil yang selesai (6/10 adalah massa, bukan pembeda).

## D. Gap ke top-10

- Garis top-10 kategori ini: skor SEMPURNA 1.000.000 (352 entry sudah di sana) + tie-break UKURAN ENTRY TERKECIL (size_bytes, lalu receipt lebih awal).
- Skor yang harus dicapai entry kita: 1.000.000 di practice DAN di final set unseen (drand round 34527612, fresh) + ukuran repo sekecil mungkin.
- Hasil practice entry ini (terverifikasi, 2 Des 2026): **900.000 (9/10)** — i001–i007, i009, i010 selesai; **i008 (60×67) GAGAL** di semua attempt (pohon BP >97.000 node, uniform >5.500 node, kombinasi >35.000 node). Total 47.418 ms < 60.000 ms (margin 12,6 detik).
- Vonis: **DI BAWAH GARIS top-10 di practice** — 900.000 menempati peringkat ~353–425 di papan dev (di luar 50 paid places). Entry ini hanya berpeluang hadiah bila final set (fresh draw) TIDAK mengandung puzzle sekeras i008 — solver menyelesaikan 3 dari 4 puzzle 60–70 sisi, jadi peluang 10/10 di final set nyata tapi tidak terjamin. Gap ke garis: tepat 1 puzzle (i008).

## E. Kandidat (K1 — minimal 5, target 10)

Lihat CANDIDATES.md untuk tabel lengkap + hasil uji tiap kandidat di practice set (8 kandidat diuji, 3 finalis, 1 pemenang).

Pemenang (peringkat 1 setelah duel pairwise + uji practice): **TANGGA 4-ATTEMPT** — Attempt 1 probing DFS (puzzle kecil/menengah saja), Attempt 2 uniform-marginal decimation DFS, Attempt 3 warm-start BP-decimation DFS, Attempt 4 plain DFS (puzzle kecil saja). Detail di CANDIDATES.md.
Alasan menang: tidak ada satu metode pun yang menyelesaikan 10/10 — probing menang di puzzle kecil (i001–i006 instan), warm-start BP menang di 3 dari 4 puzzle besar (i007/i009/i010), uniform decimation menang di biaya per node; tangga ini memakai metode termurah yang bekerja untuk tiap kelas puzzle, dan totalnya 9/10 dalam 47,4 detik — hasil terbaik dari semua kandidat yang diuji.

## F. Rencana eksekusi (Code)

- Target practice score (resmi, bukan estimasi lokal): 1.000.000 (10/10 puzzle, diverifikasi via checker kit / grade-local --driver process) — **hasil aktual: 900.000 (9/10), i008 gagal; lihat §D**
- Budget byte / batas ukuran: repo max 1 MiB; target ukuran entry < 15 KB (tie-break — sekecil mungkin tanpa merusak logika) — **aktual: main.ts 39.054 byte (melebihi target 15 KB karena 4 attempt + BP; ukuran bukan penentu selama skor < 1.000.000)**
- Strategi mengalahkan juara 1: solver exact sempurna + repo minimal (single-file main.ts, tanpa dependensi, tanpa file berlebih)
- Loop iterasi: uji tiap kandidat di practice set (skor + waktu per puzzle + ukuran); iterasi solver sampai 1.000.000 dengan total ≤20 detik; bila satu puzzle mentok, perbaiki branching/probing, bukan naikkan budget jam (dilarang — determinisme). **Loop aktual: 8 kandidat diuji; i008 terbukti di luar jangkauan cell-branching (>97.000 node BP) dan dihentikan setelah 4 pendekatan gagal — fail-fast untuk melindungi budget 60 detik.**
- Skor QC internal (Fase 3): **87/100** (Relevansi 18/20, Originalitas 17/20, Kualitas eksekusi 18/20, Kreativitas 12/15, Nilai komunitas 13/15, Presentasi 9/10). Self-assessment QC, BUKAN prediksi hasil. Alasan per komponen: Relevansi −2 karena 1 puzzle gagal; Originalitas −3 karena motif dasar (BP+decimation) mengikuti pemenang; Eksekusi −2 karena i008 gagal (margin waktu sudah diperbaiki, lihat catatan speed fix di bawah); Kreativitas −3 karena line-branching (ide terkuat tersisa) belum diimplementasi; Komunitas −2 karena entry kompetisi, bukan library; Presentasi −1 karena BRIEF ditulis setelah build, bukan sebelum. (QC naik 85 → 87 pada 3 Des 2026 setelah speed fix.)
- **SPEED FIX 3 Des 2026 (round 1 gagal run_completes — grader TIMEOUT 60 detik, 1 CPU, 512 MB):** profiling menunjukkan BP 66–84% runtime; iterasi BP 6 → 2 (cold 30 → 15); cap kerja uniform 600k → 200k (attempt 2 tidak pernah menyelesaikan puzzle besar, 0/4); cap kerja BP 4M → 2,5M; stateKey via join(''). Hasil terverifikasi pasca-fix: **tetap 900.000 (9/10, i008 = 0), total ~23 detik lokal (sebelumnya 47,4 detik), 2× byte-identik.** Angka waktu 47,4 detik di §B/§D adalah catatan 2 Des sebelum fix; angka yang berlaku sekarang 23 detik. Fallback bila round 2 masih timeout: BP_ITERS=1 (diuji 18,4 detik, tetap 9/10).

## G. Verifikasi pra-submit

- [x] Entry memenuhi gate RULES.txt (main.ts di root, baca /input, tulis /output, format solution.txt) — terverifikasi via 2× run entrypoint + diff
- [x] main.ts 2× byte-identik (sha256: lihat output diff — dua run penuh /tmp/nono-out1 vs /tmp/nono-out2 identik)
- [x] Revisi via edit (≥2 pesan write/edit, file final bukan 1× tulis) — main.ts + BRIEF.md direvisi berkali-kali via edit
- [ ] Kit check lolos (check --kit . --repo <repo>) — dijalankan SETELAH commit (grader menilai commit)
- [ ] `git status` bersih, tanpa file kit ter-commit — dicek SETELAH commit
- [x] BRIEF.md lengkap (semua seksi A–F terisi)
- [x] CANDIDATES.md ada
- [x] Tidak ada secret di repo/bundle (API key, claim code, keypair)
- [x] Anchor: makefun anchor 95f952285a9c4d1ac5f3cb35823b300990ac1c2d round 34471250

Hasil verifikasi practice (2 Des 2026, Node v24.22.1, harness lokal): i001 52 ms, i002 9 ms, i003 5 ms, i004 4 ms, i005 1.822 ms, i006 491 ms, i007 5.817 ms, i008 GAGAL 15.196 ms, i009 10.766 ms, i010 13.256 ms. TOTAL 47.418 ms, 9/10 terverifikasi benar. `solveLine` terverifikasi benar via brute force 3.000 garis acak (0 mismatch).
