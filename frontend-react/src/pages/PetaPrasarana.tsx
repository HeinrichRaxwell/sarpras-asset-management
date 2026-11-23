import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, Polyline, useMap } from 'react-leaflet';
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
interface RouteFile {
  jumlah_relasi: number;
  relasi: { c: string; g: [number, number][] }[];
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

function FitBounds({ pts }: { pts: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (pts.length > 1) {
      map.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 8 });
      map.setMaxBounds(INDONESIA_BOUNDS);
      map.setMinZoom(5);
    }
  }, [pts, map]);
  return null;
}

export default function PetaPrasarana() {
  const [data, setData] = useState<RailData | null>(null);
  const [routes, setRoutes] = useState<RouteFile | null>(null);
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
    fetch('/rail-routes.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j: RouteFile) => setRoutes(j))
      .catch(() => setRoutes(null));
  }, []);

  const wilkerList = useMemo(() => ['Semua', ...Object.keys(data?.wilker ?? {})], [data]);

  const norm = (s: string) => s.toLowerCase().replace(/^stasiun\s+/, '');
  const matchW = (w: string) => wilker === 'Semua' || w === wilker;
  const term = q.trim().toLowerCase();
  const namedStasiun = useMemo(
    () => (data?.stasiun ?? []).filter((s) => (s.nama ?? '').trim() && (s.kode ?? '').trim()),
    [data],
  );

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
    const kodeRel = new Map<string, [number, number][]>();
    (routes?.relasi ?? []).forEach((r) => kodeRel.set(r.c.toUpperCase(), r.g));

    const kodeSt = new Map<string, [number, number]>();
    (data?.stasiun ?? []).forEach((s) => {
      const k = (s.kode ?? '').toUpperCase().trim();
      if (k && s.lat != null && s.lng != null) kodeSt.set(k, [s.lat, s.lng]);
    });

    const stKode = (f: string) => ((f || '').toUpperCase().match(/^\s*([A-Z0-9]{2,6})\s*-/) || [])[1] ?? null;

    // ujung yang kosong di kolom st_awal/st_akhir sering masih tertulis di nama lintas
    const namaKode = new Map<string, string>();
    (data?.stasiun ?? []).forEach((s) => {
      const k = (s.kode ?? '').toUpperCase().trim();
      const nm = (s.nama ?? '').toUpperCase().replace(/^STASIUN\s+/, '').replace(/\s*\(.*\)$/, '').trim();
      if (!k || !nm) return;
      namaKode.set(nm, k);
    });

    const kodeDariNama = (nm: string): string | null => {
      const clean = nm.toUpperCase().replace(/^STASIUN\s+/, '').replace(/\s*\(.*\)$/, '').trim();
      if (namaKode.has(clean)) return namaKode.get(clean)!;
      for (const [name, k] of namaKode) {
        if (name.startsWith(clean) || clean.startsWith(name)) return k;
      }
      return null;
    };

    const ujung = (kolom: string, namaLintas: string, posisi: 'awal' | 'akhir'): string | null => {
      const k = stKode(kolom);
      if (k) return k;
      const parts = namaLintas.split(/\s*-\s*/);
      const cand = posisi === 'awal' ? parts[0] : parts[parts.length - 1];
      return cand ? kodeDariNama(cand) : null;
    };

    return (data?.lintas ?? [])
      .filter((l) => matchW(l.wilker) && (!term || l.nama.toLowerCase().includes(term) || l.kode.toLowerCase().includes(term)))
      .map((l) => {
        const a = ujung(l.st_awal, l.nama, 'awal');
        const b = ujung(l.st_akhir, l.nama, 'akhir');
        // kolom lat_awal/lat_akhir pada sumber tidak akurat; pakai koordinat stasiun
        const pa = a ? kodeSt.get(a) : null;
        const pb = b ? kodeSt.get(b) : null;
        if (!pa || !pb) return null;

        const rel = kodeRel.get(`${a}-${b}`) ?? kodeRel.get(`${b}-${a}`);
        const coords: [number, number][] = rel
          ? rel.map(([lng, lat]) => [lat, lng] as [number, number])
          : [pa, pb];

        return {
          id: l.id,
          coords,
          asli: !!rel,
          title: l.nama,
          sub: `${l.kode} · ${l.wilker} · ${a} → ${b}${rel ? '' : ' (garis langsung)'}`,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [data, routes, wilker, term]);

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

  const totalAktif = ptsStasiun.length + ptsJembatan.length + linesLintas.length + ptsGudang.length + ptsTerowongan.length;



  const stasiunList = useMemo(() =>
    namedStasiun.filter((s) => matchW(s.wilker) &&
      (!term || norm(s.nama).includes(term) || s.kode.toLowerCase().includes(term)))
      .sort((a, b) => a.nama.localeCompare(b.nama)),
    [namedStasiun, wilker, term]);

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
              <span className="ml-auto text-[10.5px] uppercase tracking-widest text-muted">{totalAktif} titik tampil</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-2.5">
              {LAYERS.map((l) => (
                <button key={l.key} onClick={() => setActive((a) => ({ ...a, [l.key]: !a[l.key] }))}
                  className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider transition-opacity ${active[l.key] ? 'opacity-100' : 'opacity-35'}`}
                  style={{ background: `${l.color}22`, color: l.color }}>
                  <span className="h-2 w-2 rounded-full" style={{ background: l.color }} />
                  {l.label}
                </button>
              ))}
              <select value={wilker} onChange={(e) => setWilker(e.target.value)}
                className="ml-auto rounded-[10px] border border-line bg-white/50 px-3 py-1.5 text-[12.5px] text-ink dark:bg-white/5">
                {wilkerList.map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama/kode…"
                  className="w-44 rounded-[10px] border border-line bg-white/50 py-1.5 pl-9 pr-3 text-[12.5px] text-ink placeholder:text-muted/70 focus:border-brand focus:outline-none dark:bg-white/5" />
              </div>
            </div>
            <div className="relative h-[520px]">
              <MapContainer center={INDONESIA_CENTER} zoom={5} minZoom={5} maxZoom={12}
                  maxBounds={INDONESIA_BOUNDS} maxBoundsViscosity={1}
                  scrollWheelZoom className="h-full w-full" attributionControl={false}>
                <TileLayer
                  url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                  maxZoom={19}
                />
                <FitBounds pts={[...ptsStasiun, ...ptsJembatan, ...ptsGudang, ...ptsTerowongan].slice(0, 400).map((p) => [p.lat, p.lng])} />

                {active.stasiun && ptsStasiun.slice(0, 1200).map((p, i) => (
                  <CircleMarker key={`st-${i}`} center={[p.lat, p.lng]} radius={4}
                    pathOptions={{ color: '#F5B301', fillColor: '#F5B301', fillOpacity: 0.9, weight: 1 }}>
                    <Popup><b>{p.title}</b><br />{p.sub}</Popup>
                  </CircleMarker>
                ))}
                {active.jembatan && ptsJembatan.slice(0, 1500).map((p, i) => (
                  <CircleMarker key={`jb-${i}`} center={[p.lat, p.lng]} radius={3}
                    pathOptions={{ color: '#38BDF8', fillColor: '#38BDF8', fillOpacity: 0.75, weight: 1 }}>
                    <Popup><b>{p.title}</b><br />{p.sub}</Popup>
                  </CircleMarker>
                ))}
                {active.lintas && linesLintas.map((l) => (
                  <Polyline key={`lt-${l.id}`} positions={l.coords}
                    pathOptions={{ color: l.asli ? '#34D399' : '#64748B', weight: l.asli ? 2.5 : 1.6, opacity: l.asli ? 0.85 : 0.5, dashArray: l.asli ? undefined : '4 4' }}>
                    <Popup><b>{l.title}</b><br />{l.sub}</Popup>
                  </Polyline>
                ))}
                {active.gudang && ptsGudang.map((p, i) => (
                  <CircleMarker key={`gd-${i}`} center={[p.lat, p.lng]} radius={6}
                    pathOptions={{ color: '#F87171', fillColor: '#F87171', fillOpacity: 0.9, weight: 1 }}>
                    <Popup><b>{p.title}</b><br />{p.sub}</Popup>
                  </CircleMarker>
                ))}
                {active.terowongan && ptsTerowongan.map((p, i) => (
                    <CircleMarker key={`tw-${i}`} center={[p.lat, p.lng]} radius={6}
                      pathOptions={{ color: '#C084FC', fillColor: '#C084FC', fillOpacity: 0.9, weight: 1 }}>
                      <Popup><b>{p.title}</b><br />{p.sub}</Popup>
                    </CircleMarker>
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
              <table className="w-full text-left text-[12.5px]">
                <thead className="sticky top-0 z-10 bg-surface-2/95 backdrop-blur">
                  <tr className="text-[10.5px] uppercase tracking-widest text-muted">
                    <th className="w-12 px-4 py-3">No</th>
                    <th className="w-24 px-4 py-3">Kode</th>
                    <th className="px-4 py-3">Nama Stasiun</th>
                    <th className="px-4 py-3">Wilker</th>
                    <th className="w-20 px-4 py-3">Kelas</th>
                    <th className="w-20 px-4 py-3">Jalur</th>
                    <th className="w-32 px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {stasiunList.map((s, i) => (
                    <tr key={s.id} onClick={() => { if (s.lat && s.lng) { setActive({ stasiun: true, jembatan: false, lintas: false, gudang: false, terowongan: false }); wrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }}
                      className="cursor-pointer border-t border-line transition-colors hover:bg-brand-soft/60">
                      <td className="px-4 py-2.5 tabular-nums text-muted">{i + 1}</td>
                      <td className="px-4 py-2.5 font-mono text-[11.5px] text-brand">{s.kode || '-'}</td>
                      <td className="px-4 py-2.5 font-semibold">{s.nama.replace(/^Stasiun\s+/i, '')}</td>
                      <td className="px-4 py-2.5 text-muted">{s.wilker}</td>
                      <td className="px-4 py-2.5 tabular-nums">{s.kelas || '-'}</td>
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
            </div>
          </div>
        </div>
      )}
    </>
  );
}