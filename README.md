<div align="center">

# RAILPRAS

**Sistem Manajemen Aset Sarana & Prasarana Perkeretaapian**

[![Live](https://img.shields.io/badge/Live-sarpras.heinrichraxwell.my.id-F5B301?style=flat-square)](https://sarpras.heinrichraxwell.my.id/)
[![Runtime](https://img.shields.io/badge/Runtime-Cloudflare%20Workers-F38020?style=flat-square&logo=cloudflare)](https://workers.cloudflare.com/)
[![Database](https://img.shields.io/badge/Database-Cloudflare%20D1-0A1128?style=flat-square)](https://developers.cloudflare.com/d1/)
[![Frontend](https://img.shields.io/badge/Frontend-React%2019%20%2B%20Vite-646CFF?style=flat-square&logo=react)](https://react.dev/)
[![Language](https://img.shields.io/badge/Language-TypeScript%20%2B%20JavaScript-3178C6?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![License](https://img.shields.io/badge/License-Academic-grey?style=flat-square)](#lisensi)

</div>

---

RAILPRAS adalah konsol operasional full-stack untuk mengelola aset sarana dan prasarana perkeretaapian: katalog aset, penerimaan barang di gudang transit, peminjaman, mutasi antar-depot, servis preventif dan kuratif, penyusutan, penghapusan dan lelang, sampai laporan KIR (Kartu Inventaris Ruang). Ada juga peta prasarana dan pelacakan posisi kereta secara live.

Aplikasi berjalan di satu Worker Cloudflare yang menyajikan SPA React sekaligus API JSON, dengan D1 sebagai database.

**Produksi:** https://sarpras.heinrichraxwell.my.id/

## Daftar Isi

- [Fitur](#fitur)
- [Tech Stack](#tech-stack)
- [Arsitektur](#arsitektur)
- [Struktur Proyek](#struktur-proyek)
- [Memulai (Development)](#memulai-development)
- [Deployment (Cloudflare)](#deployment-cloudflare)
- [Variabel Lingkungan & Secret](#variabel-lingkungan--secret)
- [API](#api)
- [Role & Hak Akses](#role--hak-akses)
- [Keamanan](#keamanan)
- [Testing](#testing)
- [Troubleshooting](#troubleshooting)
- [Lisensi](#lisensi)

## Fitur

| Modul | Kemampuan |
|---|---|
| **Dashboard** | KPI aset, grafik sebaran, peringatan otomatis, aktivitas terbaru |
| **Data Aset** | Katalog aset, QR token, dokumen lampiran, filter dan pencarian |
| **Gudang Transit** | Penerimaan barang masuk dan QC sebelum masuk katalog |
| **Master Data** | Kategori (umur ekonomis, persen penyusutan), Lokasi hierarkis Gedung → Lantai → Ruang, Sumber Dana |
| **Peminjaman** | Pencatatan pinjam, tenggat kembali, penalti keterlambatan |
| **Mutasi** | Perpindahan aset antar-lokasi dengan nomor BAST |
| **Servis** | Kuratif (kerusakan, vendor, biaya aktual) dan Preventif (jadwal berkala) |
| **Penyusutan** | Garis lurus dan saldo menurun, uji impairment |
| **Penghapusan & Lelang** | Usulan penghapusan (Musnah / Lelang / Hibah), alur persetujuan, catatan ketentuan per sumber dana |
| **Verifikasi** | Inventarisasi fisik (stock opname) per sesi dan per item |
| **Laporan KIR** | Kartu Inventaris Ruang per lokasi |
| **Audit Trail** | Jejak siapa melakukan apa dan kapan, dengan pagination |
| **Pengguna** | Manajemen akun, role, reset password |
| **Peta Prasarana** | Peta interaktif prasarana kereta api Indonesia |
| **Peta Hidup** | Posisi kereta live (jadwal GAPEKA) plus GPS KRL, diperbarui berkala |

## Tech Stack

| Layer | Teknologi |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS 4, React Router 7 |
| Visualisasi | Chart.js 4, Leaflet 1.9, GSAP 3, Lucide icons |
| Backend | Cloudflare Workers, Hono 4, Zod 4 |
| Database | Cloudflare D1 (SQLite) |
| Auth | JWT, bcryptjs |
| Testing | Node test runner (unit), Playwright (UI), skrip QA Python (API) |
| Deploy | Wrangler 4, Cloudflare Workers Static Assets |

## Arsitektur

Satu Worker melayani dua hal sekaligus:

```
Browser
   │
   ▼
Cloudflare Worker "sarpras"
   ├── /api/*  ──► Hono router ──► D1 (SQLite)
   └── /*      ──► Static Assets (hasil build Vite)
```

- `run_worker_first = ["/api/*"]` memastikan request API tidak pernah tertangkap fallback SPA.
- Semua query memakai parameter terikat (`db.prepare(...).bind(...)` lewat adapter `src/db.js`), bukan interpolasi string.
- Middleware global memegang rate limit, pemblokiran metode tulis untuk akun read-only, dan header keamanan.
- Data live (jadwal dan GPS kereta) di-cache di edge dengan pola stale-while-revalidate, supaya request tidak menunggu upstream.

## Struktur Proyek

```
sarpras-asset-management/
├── frontend-react/            # SPA React + Vite
│   ├── src/
│   │   ├── pages/             # 20 halaman (aset, servis, peta, verifikasi, ...)
│   │   ├── components/        # AppShell, PetaTabs, UI primitives
│   │   ├── context/           # Tema, Toast
│   │   └── lib/               # Klien API, util
│   ├── public/                # Aset statis: favicon, rail-data.json, sitemap
│   └── vite.config.ts         # Proxy /api → localhost:3001 saat dev
├── worker/                    # Cloudflare Worker
│   ├── src/
│   │   ├── index.js           # Entry: middleware, mount route
│   │   ├── routes/            # 18 modul route API
│   │   ├── auth.js            # JWT, RBAC, audit
│   │   ├── db.js  sql.js      # Adapter D1 + penerjemah placeholder
│   │   └── helpers.js         # Validasi, pagination, error
│   ├── migrations/            # Skema dan seed D1
│   ├── test/                  # Unit test (db, sql, jwt, schema, seed)
│   └── wrangler.toml
├── docs/PERANCANGAN.md        # Perancangan sistem
├── scripts/backup-db.sh       # Backup database
└── verify/                    # Screenshot hasil verifikasi UI
```

## Memulai (Development)

**Prasyarat**

- Node.js 20+
- npm
- Akun Cloudflare dengan database D1 (untuk mode remote)

```bash
git clone https://github.com/HeinrichRaxwell/sarpras-asset-management.git
cd sarpras-asset-management
npm install
cd worker && npx wrangler login && cd ..
```

**Setup database D1**

```bash
cd worker
npx wrangler d1 create sarpras-db          # sekali saja, lalu salin database_id ke wrangler.toml
npx wrangler d1 migrations apply sarpras-db --remote
npx wrangler secret put JWT_SECRET         # string acak panjang
```

**Jalankan**

```bash
# Terminal 1: Worker + API (port 8787)
cd worker && npx wrangler dev

# Terminal 2: Frontend dev server (port 5173, proxy /api → 3001)
cd frontend-react && npm run dev
```

Catatan: `vite.config.ts` mem-proxy `/api` ke `http://localhost:3001`. Kalau memakai `wrangler dev` (8787), sesuaikan port proxy-nya atau jalankan Worker di 3001.

Untuk pratinjau hasil build seperti di produksi (satu origin):

```bash
cd frontend-react && npm run build
cd ../worker && npx wrangler dev      # menyajikan dist/ sebagai assets
```

## Deployment (Cloudflare)

```bash
cd frontend-react && npm run build
cd ../worker
CLOUDFLARE_ACCOUNT_ID=<account_id> npx wrangler deploy
```

Wrangler mengunggah `src/` sebagai Worker dan `../frontend-react/dist` sebagai static assets, lalu memasang route pada domain yang dikonfigurasi.

## Variabel Lingkungan & Secret

| Nama | Jenis | Keterangan |
|---|---|---|
| `JWT_SECRET` | Secret (wajib) | Kunci tanda tangan JWT. Tanpa ini server menolak melayani API. Tidak boleh di-hardcode. |
| `NODE_ENV` | Var | `production` di wrangler.toml |
| `DB` | Binding D1 | Database `sarpras-db` |
| `ASSETS` | Binding Assets | Folder `frontend-react/dist` |

Secret tidak pernah masuk repo. File `.env*` dan `.dev.vars` sudah di-ignore.

## API

Semua respons berbentuk `{ ok: true, data, meta? }` atau `{ ok: false, error }`.

| Method | Path | Fungsi |
|---|---|---|
| POST | `/api/auth/login` | Login, mengembalikan JWT |
| GET/POST | `/api/auth/...` | Profil dan ganti password |
| GET | `/api/dashboard` | KPI dan agregat |
| CRUD | `/api/aset` | Katalog aset |
| CRUD | `/api/kategori` · `/api/lokasi` · `/api/sumber-dana` | Master data |
| GET/POST | `/api/gudang-transit` | Penerimaan dan QC |
| CRUD | `/api/peminjaman` · `/api/mutasi` · `/api/servis` | Operasional |
| GET/POST | `/api/penyusutan` | Hitung penyusutan |
| GET/POST | `/api/penghapusan` · PATCH `/:id/approve` | Usulan dan persetujuan |
| CRUD | `/api/verifikasi` | Sesi opname dan item |
| GET | `/api/kir/:lokasiId` | Kartu Inventaris Ruang |
| GET/POST | `/api/dokumen` | Dokumen aset |
| GET | `/api/audit` | Audit trail |
| CRUD | `/api/users` | Pengguna |
| GET | `/api/live/trains` · `/api/live/gps` | Data kereta live |

## Role & Hak Akses

| Role | Akses |
|---|---|
| `admin` | Penuh, termasuk persetujuan dan manajemen pengguna |
| `petugas` | Operasional tulis (aset, servis, mutasi, penghapusan) |
| `pimpinan` | Persetujuan dan pembacaan |
| Akun *read-only* | Hanya baca. Semua metode tulis (POST/PUT/PATCH/DELETE) ditolak 403 oleh middleware, apa pun routenya. |

## Keamanan

- JWT wajib, tanpa fallback secret default. Token diverifikasi di server.
- Hak akses dicek ulang dari database setiap request, jadi akun yang dinonaktifkan langsung kehilangan akses walau tokennya belum kedaluwarsa.
- Pemblokiran tulis untuk akun read-only diterapkan di middleware global, bukan per-route.
- Rate limit per IP untuk seluruh `/api/*` dan khusus endpoint login.
- Password di-hash dengan bcrypt.
- Validasi input dengan Zod; query selalu parameterized.
- Header keamanan: HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` (untuk API dan file statis via `_headers`).

## Testing

```bash
# Unit test Worker
cd worker
node test/db.test.mjs
node test/sql.test.mjs
node test/jwt.test.mjs
node test/schema_sqlite.test.mjs
node test/seed.test.mjs

# Typecheck & build frontend
cd frontend-react
npx tsc -b --noEmit
npm run build

# QA API (butuh instance yang berjalan)
python qa_smoke.py          # dari root, terhadap http://localhost:8080/api

# QA UI (Playwright)
node worker/qa_ui_readonly.cjs
```

## Troubleshooting

| Gejala | Penyebab umum | Solusi |
|---|---|---|
| `Konfigurasi server belum lengkap` (500) | `JWT_SECRET` belum dipasang | `npx wrangler secret put JWT_SECRET` |
| Semua request API 401 | Token kedaluwarsa atau secret dirotasi | Login ulang |
| 403 "Akun demo hanya dapat melihat data" | Akun read-only | Pakai akun admin |
| 404 saat POST penghapusan | Kode aset tidak ada di database | Pilih aset dari dropdown, bukan mengetik manual |
| Halaman 503 "from prefetch cache" | Cache prefetch browser, bukan server | Hard refresh (Ctrl+Shift+R) |
| Data live kereta lambat | Upstream lambat saat cache dingin | Sudah dimitigasi edge cache; ulang beberapa detik |

## Lisensi

Proyek akademik. Dibuat untuk keperluan tugas mata kuliah dan pengembangan pribadi.

---

<div align="center">

Dibuat oleh [Heinrich Raxwell](https://heinrichraxwell.my.id/) · Universitas Pamulang

</div>
