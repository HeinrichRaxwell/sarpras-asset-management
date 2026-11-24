import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Search } from 'lucide-react';
import { PageHeader } from '@/components/ui';
import PetaTabs from '@/components/PetaTabs';

interface Wilker {
  [k: string]: { stasiun: number; jembatan: number; lintas: number; petak: number; gudang: number; terowongan: number };
}
interface Stasiun { id: string; kode: string; nama: string; wilker: string; kelas: string; lat: number | null; lng: number | null; beroperasi: string; jalur: number | null; }
interface Jembatan { id: string; kode: string; nomor_bh: string; wilker: string; jenis: string; kmhm: string; panjang: number | null; lat: number | null; lng: number | null; }
interface Lintas { id: string; kode: string; nama: string; wilker: string; st_awal: string; st_akhir: string; lat_awal: number | null; lng_awal: number | null; lat_akhir: number | null; lng_akhir: number | null; }
interface Gudang { id: string; kode: string; nama: string; wilker: string; alamat: string; lat: number | null; lng: number | null; }
interface Terowongan { id: string; kode: string; nama: string; wilker: string; panjang: number | null; tahun: number | null; lat: number | null; lng: number | null; }
interface RailData {
  sumber: string;
  wilker: Wilker;
  stasiun: Stasiun[];
  jembatan: Jembatan[];
  lintas: Lintas[];
  gudang: Gudang[];
  terowongan: Terowongan[];
  petak: { wilker: string; sheet: string; petak: number; geometri: number }[];
}
interface LintasGeo {
  id: string; kode: string; nama: string; a: string; b: string;
  km: number; n: number; g: [number, number][];
}
interface LintasFile {
  jumlah: number;
  lintas: LintasGeo[];
  gagal: { kode: string; nama: string }[];
}

type LayerKey = 'stasiun' | 'jembatan' | 'lintas' | 'gudang' | 'terowongan';
const LAYERS: { key: LayerKey; label: string; color: string }[] = [
  { key: 'stasiun', label: 'Stasiun', color: '#F5B301' },
  { key: 'jembatan', label: 'Jembatan', color: '#38BDF8' },
  { key: 'lintas', label: 'Lintas', color: '#34D399' },
  { key: 'gudang', label: 'Gudang', color: '#F87171' },
  { key: 'terowongan', label: 'Terowongan', color: '#C084FC' },
];

const INDONESIA_BOUNDS: L.LatLngBoundsExpression = [[-11, 95], [6, 141]];
const INDONESIA_CENTER: [number, number] = [-2.5, 118];

// Ikon prasarana: bentuk berbeda per jenis objek, bukan titik bulat seragam.
const PRAS_ICON_CACHE = new Map<string, L.DivIcon>();

function prasIcon(kind: 'stasiun' | 'gudang' | 'terowongan'): L.DivIcon {
  const cached = PRAS_ICON_CACHE.get(kind);
  if (cached) return cached;

  const svg = {
    // Stasiun: gedung beratap peron bergaris kuning.
    stasiun:
      `<rect x="1.5" y="8.5" width="15" height="7.5" rx="1" fill="#F5B301" stroke="#fff" stroke-width="1.2"/>` +
      `<path d="M1 8.5 L9 2.5 L17 8.5 Z" fill="#B8860B" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/>` +
      `<rect x="3.6" y="10.6" width="3" height="2.6" fill="#0A1B2E"/>` +
      `<rect x="12.4" y="10.6" width="3" height="2.6" fill="#0A1B2E"/>` +
      `<rect x="7.6" y="10.6" width="2.8" height="5.4" fill="#fff"/>`,
    // Gudang: atap miring + pintu gulung.
    gudang:
      `<path d="M1.5 9 L9 3 L16.5 9 L16.5 16 L1.5 16 Z" fill="#F87171" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/>` +
      `<rect x="5.5" y="9.5" width="7" height="6.5" rx="0.6" fill="#0A1B2E"/>` +
      `<path d="M5.5 11.2 H12.5 M5.5 12.9 H12.5 M5.5 14.6 H12.5" stroke="#F87171" stroke-width="0.7"/>`,
    // Terowongan: lengkung portal dengan rel.
    terowongan:
      `<path d="M2 16 L2 9 Q2 3.2 9 3.2 Q16 3.2 16 9 L16 16 Z" fill="#C084FC" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/>` +
      `<path d="M5.4 16 L5.4 9.4 Q5.4 6.6 9 6.6 Q12.6 6.6 12.6 9.4 L12.6 16 Z" fill="#0A1B2E"/>` +
      `<path d="M9 6.6 V16" stroke="#C084FC" stroke-width="0.8"/>`,
  }[kind];

  const icon = L.divIcon({
    className: 'railpras-pras-icon',
    iconSize: [18, 18],
    iconAnchor: [9, 16],
    popupAnchor: [0, -14],
    html: `<svg width="18" height="18" viewBox="0 0 18 18" style="filter:drop-shadow(0 1px 2px rgba(0,0,0,.4))">${svg}</svg>`,
  });
  PRAS_ICON_CACHE.set(kind, icon);
  return icon;
}

function FitBounds({ pts }: { pts: [number, number][] }) {
  const map = useMap();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || pts.length < 2) return;
    done.current = true;
    // Container baru terukur setelah layout+zoom CSS selesai; tanpa invalidateSize
    // fitBounds memakai ukuran 0 dan hasilnya memotong wilayah timur.
    requestAnimationFrame(() => {
      map.invalidateSize();
      map.setMaxBounds(INDONESIA_BOUNDS);
      const w = map.getSize().x;
      map.setMinZoom(w < 520 ? 3.6 : w < 900 ? 4.4 : 5);
      map.fitBounds(L.latLngBounds(pts), { padding: [24, 24], maxZoom: 8 });
    });
  }, [pts, map]);
  return null;
}

export default function PetaPrasarana() {
  const [data, setData] = useState<RailData | null>(null);
  const [lintasGeo, setLintasGeo] = useState<LintasFile | null>(null);
  const [limit, setLimit] = useState(60);
  const [err, setErr] = useState('');
  const [active, setActive] = useState<Record<LayerKey, boolean>>({
    stasiun: true, jembatan: false, lintas: false, gudang: false, terowongan: false,
  });
  const [wilker, setWilker] = useState('Semua');
  const [q, setQ] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch('/rail-data.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j: RailData) => setData(j))
      .catch((e) => setErr((e as Error).message));
    fetch('/rail-lintas.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j: LintasFile) => setLintasGeo(j))
      .catch(() => setLintasGeo(null));
  }, []);

  const wilkerList = useMemo(() => ['Semua', ...Object.keys(data?.wilker ?? {})], [data]);

  const norm = (s: string) => s.toLowerCase().replace(/^stasiun\s+/, '');
  const matchW = (w: string) => wilker === 'Semua' || w === wilker;
  const term = q.trim().toLowerCase();
  const namedStasiun = useMemo(() => {
    const byKode = new Map<string, Stasiun>();
    for (const s of data?.stasiun ?? []) {
      if (!(s.nama ?? '').trim() || !(s.kode ?? '').trim()) continue;
      // Sumber mencampur baris petak ("B0115/B0126/ MONTELAN", kode "IB-KRL-JN") dan
      // placeholder/sisa header ("NON-STA-NEW-3", "KODE OPERATOR") ke tabel stasiun.
      if (/^[A-Z]{1,2}-/.test(s.kode.trim()) || /B\d{4}\/B\d{4}/.test(s.nama)) continue;
      if (/^NON-STA/i.test(s.kode.trim()) || /^(KODE OPERATOR|OPERATOR)$/i.test(s.nama.trim())) continue;
      const key = s.kode.trim().toUpperCase();
      const prev = byKode.get(key);
      // Sumber punya baris kembar "Tanpa Wilker" tanpa atribut apa pun
      if (!prev || (!prev.wilker && s.wilker) || (!prev.lat && s.lat)) byKode.set(key, s);
    }
    return [...byKode.values()];
  }, [data]);

  const ptsStasiun = useMemo(() =>
    namedStasiun.filter((s) => s.lat && s.lng && matchW(s.wilker) &&
      (!term || norm(s.nama).includes(term) || s.kode.toLowerCase().includes(term)))
      .map((s) => ({ lat: s.lat as number, lng: s.lng as number, title: s.nama, sub: `${s.kode} · ${s.wilker} · Kelas ${s.kelas || '-'} · ${s.jalur ?? '-'} jalur` })),
    [namedStasiun, wilker, term]);

  const ptsJembatan = useMemo(() =>
    (data?.jembatan ?? []).filter((j) => j.lat && j.lng && matchW(j.wilker) &&
      (!term || j.kode.toLowerCase().includes(term) || j.nomor_bh.toLowerCase().includes(term) || String(j.panjang ?? '').includes(term)))
      .map((j) => ({ lat: j.lat as number, lng: j.lng as number, title: `Jembatan ${j.nomor_bh || j.kode}`, sub: `${j.kmhm} · ${j.panjang ?? '-'} m · ${j.wilker}` })),
    [data, wilker, term]);

  const linesLintas = useMemo(() => {
    if (!lintasGeo) return [];
    const geoById = new Map(lintasGeo.lintas.map((x) => [x.id, x]));
    return (data?.lintas ?? [])
      .filter((l) => matchW(l.wilker) && (!term || l.nama.toLowerCase().includes(term) || l.kode.toLowerCase().includes(term)))
      .map((l) => {
        const g = geoById.get(l.id);
        if (!g) return null;
        return {
          id: l.id,
          coords: g.g.map(([lng, lat]) => [lat, lng] as [number, number]),
          asli: true,
          km: g.km,
          title: l.nama,
          sub: `${l.kode} · ${l.wilker} · ${g.a} → ${g.b} · ${g.km.toFixed(1)} km via rel`,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [data, lintasGeo, wilker, term]);

  // Di luar filter wilker/pencarian: dipakai untuk laporan cakupan yang jujur
  const lintasTanpaGeo = useMemo(
    () => (lintasGeo?.gagal ?? []).length,
    [lintasGeo],
  );

  const ptsGudang = useMemo(() =>
    (data?.gudang ?? []).filter((g) => g.lat && g.lng && matchW(g.wilker) &&
      (!term || g.nama.toLowerCase().includes(term) || g.kode.toLowerCase().includes(term)))
      .map((g) => ({ lat: g.lat as number, lng: g.lng as number, title: g.nama, sub: `${g.kode || '-'} · ${g.wilker}` })),
    [data, wilker, term]);

  const ptsTerowongan = useMemo(() =>
    (data?.terowongan ?? []).filter((t) => t.lat && t.lng && matchW(t.wilker) &&
      (!term || t.nama.toLowerCase().includes(term) || t.kode.toLowerCase().includes(term)))
      .map((t) => ({ lat: t.lat as number, lng: t.lng as number, title: t.nama, sub: `${t.panjang ?? '-'} m · ${t.wilker}` })),
    [data, wilker, term]);

  const totalAktif =
    (active.stasiun ? ptsStasiun.length : 0) +
    (active.jembatan ? ptsJembatan.length : 0) +
    (active.lintas ? linesLintas.length : 0) +
    (active.gudang ? ptsGudang.length : 0) +
    (active.terowongan ? ptsTerowongan.length : 0);



  const stasiunList = useMemo(() =>
    namedStasiun.filter((s) => matchW(s.wilker) &&
      (!term || norm(s.nama).includes(term) || s.kode.toLowerCase().includes(term)))
      .sort((a, b) => a.nama.localeCompare(b.nama)),
    [namedStasiun, wilker, term]);

  const fitPts = useMemo(
    () => [...ptsStasiun, ...ptsJembatan, ...ptsGudang, ...ptsTerowongan].map((p) => [p.lat, p.lng] as [number, number]),
    [ptsStasiun, ptsJembatan, ptsGudang, ptsTerowongan],
  );

  const stasiunTampil = useMemo(() => stasiunList.slice(0, limit), [stasiunList, limit]);

  return (
    <>
      <PageHeader
        title="Peta Prasarana"
        subtitle="Peta interaktif prasarana perkeretaapian Indonesia — stasiun, jembatan, lintas, gudang, dan terowongan per wilayah kereta."
      />
      <PetaTabs />

      {err && <div className="mb-4 rounded-[10px] bg-red-500/15 px-4 py-3 text-[13px] text-red-500">{err}</div>}
      {!data && !err && <div className="glass rounded-2xl p-6 text-[13px] text-muted">Memuat data prasarana…</div>}

      {data && (
        <div className="flex flex-col gap-5">
          {/* Peta */}
          <div ref={wrapRef} className="glass overflow-hidden rounded-2xl">
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
              <MapPin className="h-4 w-4 text-[#F5B301]" />
              <span className="text-[12px] font-bold uppercase tracking-[0.16em]">Peta Sebaran</span>
              <span className="ml-auto text-[10.5px] uppercase tracking-widest text-muted">{totalAktif} objek tampil</span>
            </div>
            {active.lintas && (
              <div className="border-b border-line bg-surface-2/40 px-5 py-2 text-[11.5px] text-muted">
                <b className="text-ink">{linesLintas.length}</b> lintas punya geometri rel asli
                {lintasTanpaGeo > 0 && <> · {lintasTanpaGeo} lintas belum punya rel penghubung di data sumber (tidak digambar sebagai garis lurus)</>}
              </div>
            )}
            <div className="relative border-b border-line">
              <div className="flex gap-1.5 overflow-x-auto px-3 py-2.5 [mask-image:linear-gradient(to_right,#000_calc(100%-40px),transparent)] sm:flex-wrap sm:items-center sm:gap-2 sm:px-5 sm:py-2.5 sm:[mask-image:none]">
                {LAYERS.map((l) => (
                  <button key={l.key} onClick={() => setActive((a) => ({ ...a, [l.key]: !a[l.key] }))}
                    className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[10.5px] font-bold uppercase tracking-wider transition-opacity sm:gap-2 sm:px-3 sm:text-[11px] ${active[l.key] ? 'opacity-100' : 'opacity-35'}`}
                    style={{ background: `${l.color}22`, color: l.color }}>
                    <span className="h-2 w-2 rounded-full" style={{ background: l.color }} />
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-2 border-b border-line px-3 py-2.5 sm:justify-end sm:px-5">
              <select value={wilker} onChange={(e) => { setWilker(e.target.value); setLimit(60); }}
                className="min-w-0 flex-1 rounded-[10px] border border-line bg-white/50 px-2.5 py-1.5 text-[12px] text-ink dark:bg-white/5 sm:w-auto sm:flex-none sm:text-[12.5px]">
                {wilkerList.map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
              <div className="relative min-w-0 flex-1 sm:flex-none">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input value={q} onChange={(e) => { setQ(e.target.value); setLimit(60); }} placeholder="Cari nama/kode…"
                  className="w-full rounded-[10px] border border-line bg-white/50 py-1.5 pl-9 pr-3 text-[12px] text-ink placeholder:text-muted/70 focus:border-brand focus:outline-none dark:bg-white/5 sm:w-44 sm:text-[12.5px]" />
              </div>
            </div>
            <div className="relative h-[52vw] max-h-[430px] min-h-[240px] sm:h-[640px] sm:max-h-none">
              <MapContainer center={INDONESIA_CENTER} zoom={5} maxZoom={12} zoomSnap={0.1} zoomDelta={0.5}
                  maxBounds={INDONESIA_BOUNDS} maxBoundsViscosity={1} preferCanvas
                  scrollWheelZoom className="h-full w-full">
                <TileLayer
                  attribution='&copy; OpenStreetMap'
                  url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                  maxZoom={19}
                />
                <FitBounds pts={fitPts} />

                {active.stasiun && ptsStasiun.map((p, i) => (
                  <Marker key={`st-${i}`} position={[p.lat, p.lng]} icon={prasIcon('stasiun')}>
                    <Popup><b>{p.title}</b><br />{p.sub}</Popup>
                  </Marker>
                ))}
                {active.jembatan && ptsJembatan.slice(0, 1500).map((p, i) => (
                  <CircleMarker key={`jb-${i}`} center={[p.lat, p.lng]} radius={3}
                    pathOptions={{ color: '#38BDF8', fillColor: '#38BDF8', fillOpacity: 0.75, weight: 1 }}>
                    <Popup><b>{p.title}</b><br />{p.sub}</Popup>
                  </CircleMarker>
                ))}
                {active.lintas && linesLintas.map((l) => (
                  <Polyline key={`lt-${l.id}`} positions={l.coords}
                    pathOptions={{ color: '#34D399', weight: 2.5, opacity: 0.85 }}>
                    <Popup><b>{l.title}</b><br />{l.sub}</Popup>
                  </Polyline>
                ))}
                {active.gudang && ptsGudang.map((p, i) => (
                  <Marker key={`gd-${i}`} position={[p.lat, p.lng]} icon={prasIcon('gudang')}>
                    <Popup><b>{p.title}</b><br />{p.sub}</Popup>
                  </Marker>
                ))}
                {active.terowongan && ptsTerowongan.map((p, i) => (
                  <Marker key={`tw-${i}`} position={[p.lat, p.lng]} icon={prasIcon('terowongan')}>
                    <Popup><b>{p.title}</b><br />{p.sub}</Popup>
                  </Marker>
                ))}
              </MapContainer>
            </div>
          </div>

          {/* Daftar stasiun */}
          <div className="glass overflow-hidden rounded-2xl">
            <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
              <span className="text-[12px] font-bold uppercase tracking-[0.16em]">Daftar Stasiun</span>
              <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[10.5px] font-bold tabular-nums text-brand">{stasiunList.length} stasiun</span>
              <span className="ml-auto text-[10.5px] text-muted">Klik baris untuk fokus ke titik di peta</span>
            </div>
            <div className="max-h-[420px] overflow-auto">
              {/* Mobile: kartu ringkas, tabel 7 kolom tidak terbaca di layar sempit */}
              <ul className="divide-y divide-line sm:hidden">
                {stasiunTampil.map((s) => (
                  <li key={s.id}
                    onClick={() => { if (s.lat && s.lng) { setActive({ stasiun: true, jembatan: false, lintas: false, gudang: false, terowongan: false }); wrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }}
                    className="cursor-pointer px-3.5 py-2.5 active:bg-brand-soft/60">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-brand">{s.kode}</span>
                      <span className="truncate text-[13px] font-semibold">{s.nama.replace(/^Stasiun\s+/i, '')}</span>
                      <span className={`ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[9.5px] font-bold ${s.beroperasi === 'Ya' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'}`}>
                        {s.beroperasi === 'Ya' ? 'Aktif' : s.beroperasi === 'Tidak' ? 'Nonaktif' : '-'}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted">
                      {s.wilker || 'Tanpa Wilker'} · Kelas {s.kelas && String(s.kelas) !== '999' ? s.kelas : '-'} · {s.jalur ?? '-'} jalur
                    </div>
                  </li>
                ))}
                {stasiunList.length === 0 && (
                  <li className="px-4 py-10 text-center text-[12.5px] text-muted">Tidak ada stasiun pada filter ini.</li>
                )}
              </ul>

              <table className="hidden w-full text-left text-[12.5px] sm:table">
                <thead className="sticky top-0 z-10 bg-surface-2/95 backdrop-blur">
                  <tr className="text-[10.5px] uppercase tracking-widest text-muted">
                    <th className="w-12 px-4 py-3">No</th>
                    <th className="w-28 px-4 py-3">Kode</th>
                    <th className="px-4 py-3">Nama Stasiun</th>
                    <th className="w-40 px-4 py-3">Wilker</th>
                    <th className="w-16 px-4 py-3">Kelas</th>
                    <th className="w-16 px-4 py-3">Jalur</th>
                    <th className="w-28 px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {stasiunTampil.map((s, i) => (
                    <tr key={s.id} onClick={() => { if (s.lat && s.lng) { setActive({ stasiun: true, jembatan: false, lintas: false, gudang: false, terowongan: false }); wrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }}
                      className="cursor-pointer border-t border-line transition-colors hover:bg-brand-soft/60">
                      <td className="px-4 py-2.5 tabular-nums text-muted">{i + 1}</td>
                      <td className="px-4 py-2.5 font-mono text-[11.5px] text-brand">{s.kode || '-'}</td>
                      <td className="px-4 py-2.5 font-semibold">{s.nama.replace(/^Stasiun\s+/i, '')}</td>
                      <td className="px-4 py-2.5 text-muted">{s.wilker}</td>
                      <td className="px-4 py-2.5 tabular-nums">{s.kelas && String(s.kelas) !== '999' ? s.kelas : '-'}</td>
                      <td className="px-4 py-2.5 tabular-nums">{s.jalur ?? '-'}</td>
                      <td className="px-4 py-2.5">
                        <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${s.beroperasi === 'Ya' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'}`}>
                          {s.beroperasi === 'Ya' ? 'Beroperasi' : s.beroperasi === 'Tidak' ? 'Nonaktif' : s.beroperasi || '-'}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {stasiunList.length === 0 && (
                    <tr><td colSpan={7} className="px-4 py-10 text-center text-muted">Tidak ada stasiun pada filter ini.</td></tr>
                  )}
                </tbody>
              </table>
              {stasiunTampil.length < stasiunList.length && (
                <div className="border-t border-line p-3 text-center">
                  <button onClick={() => setLimit((v) => v + 120)}
                    className="rounded-[10px] border border-line px-4 py-2 text-[12px] font-semibold text-ink transition-colors hover:bg-brand-soft/60">
                    Muat lebih banyak ({stasiunList.length - stasiunTampil.length} lagi)
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}