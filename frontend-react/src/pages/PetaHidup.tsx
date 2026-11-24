import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { PageHeader } from '@/components/ui';
import PetaTabs from '@/components/PetaTabs';
import { getToken } from '@/lib/api';

interface Train {
  id: number;
  code: string;
  name: string;
  type: string;
  relation: string;
  lat: number;
  lng: number;
  bearing: number;
  prev: string;
  next: string;
  next_at: string;
  progress: number;
  scope: string;
  gps: boolean;
}

interface GpsTrain {
  code: string;
  route: string;
  lat: number;
  lng: number;
  at: string | null;
  next: string | null;
  state: string;
  progress: number;
  eta: string | null;
}

interface GpsVehicle {
  id: string;
  route: string;
  lat: number;
  lng: number;
  bearing: number | null;
  speed: number | null;
  head: string;
}

interface GpsPayload {
  fetched_at: string;
  krl: { ts: number | null; source: string | null; count: number; age_ms: number; trains: GpsTrain[] };
  transjakarta: { enabled: boolean; ts: number | null; source: string | null; count: number; vehicles: GpsVehicle[] };
}
interface LivePayload {
  generated_at: string;
  fetched_at: string;
  region: string | null;
  live_gps: number;
  total_scheduled: number | null;
  tier: string | null;
  running: number;
  trains: Train[];
  source: string;
  error?: string;
  stale?: LivePayload;
}
interface RouteFile {
  jumlah_relasi: number;
  relasi: { c: string; g: [number, number][] }[];
}

// Palet per jenis layanan: membedakan KRL, Whoosh, antarkota, barang, lokal.
const TYPE_COLOR: Record<string, string> = {
  krl: '#F5B301',
  whoosh: '#38BDF8',
  intercity: '#34D399',
  freight: '#F87171',
  istimewa: '#C084FC',
  lokal: '#FB923C',
  kirim_rangkaian: '#94A3B8',
  lain: '#CBD5E1',
};
const TYPE_LABEL: Record<string, string> = {
  krl: 'KRL / LRT / MRT',
  whoosh: 'Whoosh',
  intercity: 'Antarkota',
  freight: 'Barang',
  istimewa: 'KA Istimewa',
  lokal: 'Lokal / Komuter',
  local: 'Lokal / Komuter',
  kirim_rangkaian: 'Kirim Rangkaian',
  lain: 'Lainnya',
};

const INDONESIA_BOUNDS: [[number, number], [number, number]] = [
  [-11, 94],
  [6.5, 141.5],
];
const INDONESIA_CENTER: [number, number] = [-2.4, 118];
const POLL_MS = 3_000;

function trainIcon(type: string, heading: number, selected: boolean) {
  const c = TYPE_COLOR[type] ?? '#CBD5E1';
  const w = selected ? 26 : 19;
  const h = selected ? 13 : 9.5;
  const stroke = selected ? 2.2 : 1.3;
  return L.divIcon({
    className: 'railpras-train-icon',
    iconSize: [w, h],
    iconAnchor: [w / 2, h / 2],
    html:
      `<div style="width:${w}px;height:${h}px;border-radius:3px;background:${c};` +
      `border:${stroke}px solid rgba(10,27,46,.9);box-shadow:0 1px 4px rgba(0,0,0,.5);` +
      `transform:rotate(${heading}deg);display:flex;align-items:center;` +
      `justify-content:space-between;padding:0 2px;box-sizing:border-box;">` +
      `<i style="display:block;width:3px;height:60%;background:rgba(10,27,46,.55);border-radius:1px"></i>` +
      `<i style="display:block;width:3px;height:60%;background:rgba(10,27,46,.55);border-radius:1px"></i>` +
      `</div>`,
  });
}

function gpsIcon(color: string, pulse: boolean) {
  return L.divIcon({
    className: 'railpras-gps-icon',
    iconSize: pulse ? [16, 16] : [11, 11],
    iconAnchor: pulse ? [8, 8] : [5.5, 5.5],
    html:
      `<div style="width:${pulse ? 16 : 11}px;height:${pulse ? 16 : 11}px;border-radius:50%;` +
      `background:${color};border:${pulse ? 2.5 : 1.8}px solid #fff;` +
      `box-shadow:0 0 0 ${pulse ? 4 : 2}px ${color}44,0 1px 5px rgba(0,0,0,.45)"></div>`,
  });
}

function RailNetwork({ routes }: { routes: RouteFile | null }) {
  return (
    <>
      {routes?.relasi.map((r) => (
        <Polyline
          key={r.c}
          positions={r.g.map(([lng, lat]) => [lat, lng] as [number, number])}
          pathOptions={{ color: '#64748B', weight: 1.5, opacity: 0.55 }}
        />
      ))}
    </>
  );
}

// 770 relasi tidak berubah selama sesi; tanpa memo seluruh jaringan rel
// digambar ulang tiap 3 detik bersama marker.
const RailNetworkMemo = memo(RailNetwork);

function FlyTo({ target }: { target: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo(target, Math.max(map.getZoom(), 12), { duration: 0.8 });
  }, [target, map]);
  return null;
}

// 4000 kendaraan TransJakarta hanya berguna di zoom kota; di zoom nasional
// marker bertumpuk jadi satu titik dan biaya render tidak sepadan.
function ZoomWatcher({ onZoom }: { onZoom: (z: number) => void }) {
  const map = useMap();
  useEffect(() => {
    const fire = () => onZoom(map.getZoom());
    fire();
    map.on('zoomend', fire);
    return () => {
      map.off('zoomend', fire);
    };
  }, [map, onZoom]);
  return null;
}

export default function PetaHidup() {
  const [data, setData] = useState<LivePayload | null>(null);
  const [routes, setRoutes] = useState<RouteFile | null>(null);
  const [gps, setGps] = useState<GpsPayload | null>(null);
  const [err, setErr] = useState('');
  const [stale, setStale] = useState(false);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [typeFilter, setTypeFilter] = useState('Semua');
  const [target, setTarget] = useState<[number, number] | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [zoom, setZoom] = useState(5);
  const [tick, setTick] = useState(0);
  const [tjOn, setTjOn] = useState(false);
  const [tjConfirm, setTjConfirm] = useState(false);
  const timerRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/live/trains', {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      const body = (await res.json()) as LivePayload;
      if (!res.ok) {
        if (body.stale) {
          setData(body.stale);
          setStale(true);
          setErr(body.error ?? '');
        } else {
          setErr(body.error ?? `HTTP ${res.status}`);
        }
        return;
      }
      setData(body);
      setStale(false);
      setErr('');
    } catch (e) {
      setErr((e as Error).message);
      setStale(true);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadGps = useCallback(async () => {
    try {
      const res = await fetch(`/api/live/gps${tjOn ? '' : '?tj=0'}`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) return;
      setGps((await res.json()) as GpsPayload);
    } catch {
      /* snapshot GPS opsional; jadwal tetap tampil */
    }
  }, [tjOn]);

  useEffect(() => {
    load();
    loadGps();
    timerRef.current = window.setInterval(() => {
      load();
      loadGps();
    }, POLL_MS);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [load, loadGps]);

  useEffect(() => {
    fetch('/rail-routes.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j: RouteFile) => setRoutes(j))
      .catch(() => setRoutes(null));
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const types = useMemo(() => {
    const set = new Set<string>();
    (data?.trains ?? []).forEach((t) => set.add(t.type));
    return ['Semua', ...Array.from(set).sort()];
  }, [data]);

  const term = q.trim().toLowerCase();
  const visible = useMemo(
    () =>
      (data?.trains ?? []).filter(
        (t) =>
          (typeFilter === 'Semua' || t.type === typeFilter) &&
          (!term ||
            t.name.toLowerCase().includes(term) ||
            t.code.toLowerCase().includes(term) ||
            t.relation.toLowerCase().includes(term)),
      ),
    [data, typeFilter, term],
  );

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    (data?.trains ?? []).forEach((t) => (map[t.type] = (map[t.type] ?? 0) + 1));
    return map;
  }, [data]);

  const ago = useMemo(() => {
    if (!data?.fetched_at) return '-';
    const s = Math.max(0, Math.floor((Date.now() - new Date(data.fetched_at).getTime()) / 1000));
    return s < 5 ? 'baru saja' : `${s} detik lalu`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, tick]);

  return (
    <>
      <PageHeader
        title="Live Map"
        subtitle="Posisi kereta di seluruh jaringan perkeretaapian Indonesia — GPS langsung untuk KRL, estimasi jadwal GAPEKA untuk antarkota, plus layer TransJakarta yang bisa diaktifkan sendiri. Diperbarui tiap 3 detik."
      />
      <PetaTabs />

      {err && (
        <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-[13px] text-amber-200">
          {stale ? 'Data mungkin tertunda: ' : 'Gagal memuat: '}
          {err}
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          { l: 'Kereta Berjalan', v: data?.running ?? 0, accent: true },
          { l: 'Jadwal Hari Ini', v: data?.total_scheduled ?? 0 },
          { l: 'GPS KRL Aktif', v: gps?.krl.count ?? 0, gps: true },
          { l: 'GPS TransJakarta', v: tjOn ? gps?.transjakarta.count ?? 0 : 'Nonaktif', gps: tjOn },
          { l: 'Diperbarui', v: ago },
        ].map((s: { l: string; v: number | string; accent?: boolean; gps?: boolean }) => (
          <div key={s.l} className="glass rounded-xl px-4 py-3">
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-widest text-muted">
              {s.gps ? <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" /> : null}
              {s.l}
            </div>
            <div className={`mt-1 text-[19px] font-extrabold tabular-nums ${s.accent ? 'text-[#F5B301]' : ''}`}>{s.v}</div>
          </div>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[13px] font-semibold">
            <span className={`h-2 w-2 rounded-full ${tjOn ? 'bg-[#F97316]' : 'bg-[var(--muted-foreground)]'}`} />
            Layer TransJakarta
          </div>
          <p className="mt-0.5 text-[11.5px] text-muted">
            {tjOn
              ? `${gps?.transjakarta.count ?? 0} kendaraan aktif · hanya tampil pada zoom 11+ · memperberat render`
              : 'Nonaktif. Sekitar 3.900 kendaraan diperbarui tiap 3 detik — mengaktifkan ini membuat peta lebih berat.'}
          </p>
        </div>
        <button
          onClick={() => (tjOn ? setTjOn(false) : setTjConfirm(true))}
          className={`shrink-0 rounded-lg px-3.5 py-2 text-[12.5px] font-semibold transition-colors ${
            tjOn
              ? 'border border-[var(--border)] text-[var(--muted-foreground)] hover:border-red-400/60 hover:text-red-400'
              : 'bg-[#F5B301] text-[#0A1B2E] hover:brightness-95'
          }`}
        >
          {tjOn ? 'Matikan TransJakarta' : 'Aktifkan TransJakarta'}
        </button>
      </div>

      {tjConfirm && (
        <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/55 p-4" onClick={() => setTjConfirm(false)}>
          <div
            className="w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-2.5">
              <span className="mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-500">
                !
              </span>
              <div>
                <h3 className="text-[15px] font-bold">Aktifkan layer TransJakarta?</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                  Sekitar <strong>3.900 kendaraan</strong> akan digambar ulang tiap 3 detik. Peta bisa terasa lebih berat,
                  terutama di perangkat kelas bawah. Marker hanya muncul saat zoom 11 atau lebih dekat.
                </p>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setTjConfirm(false)}
                className="rounded-lg border border-[var(--border)] px-3.5 py-2 text-[12.5px] font-semibold text-[var(--muted-foreground)] hover:border-[#F5B301]/60"
              >
                Batal
              </button>
              <button
                onClick={() => {
                  setTjOn(true);
                  setTjConfirm(false);
                }}
                className="rounded-lg bg-[#F5B301] px-3.5 py-2 text-[12.5px] font-semibold text-[#0A1B2E] hover:brightness-95"
              >
                Ya, aktifkan
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cari kereta, kode, atau relasi…"
          className="w-full max-w-xs rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-[13px] outline-none focus:border-[#F5B301]"
        />
        {types.map((t) => (
          <button
            key={t}
            onClick={() => setTypeFilter(t)}
            className={`rounded-lg px-3 py-1.5 text-[12px] font-semibold transition-colors ${
              typeFilter === t
                ? 'bg-[#F5B301] text-[#0A1B2E]'
                : 'border border-[var(--border)] text-[var(--muted-foreground)] hover:border-[#F5B301]/60'
            }`}
          >
            {t === 'Semua' ? 'Semua' : TYPE_LABEL[t] ?? t}
            <span className="ml-1.5 tabular-nums opacity-70">
              {t === 'Semua' ? data?.running ?? 0 : counts[t] ?? 0}
            </span>
          </button>
        ))}
      </div>

      <div className="relative overflow-hidden rounded-xl border border-[var(--border)]">
        <MapContainer
          center={INDONESIA_CENTER}
          zoom={5}
          minZoom={5}
          maxZoom={13}
          maxBounds={INDONESIA_BOUNDS}
          maxBoundsViscosity={1}
          style={{ height: 540, width: '100%' }}
          scrollWheelZoom
        >
          <TileLayer
            attribution='&copy; OpenStreetMap'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FlyTo target={target} />
          <ZoomWatcher onZoom={setZoom} />
          <RailNetworkMemo routes={routes} />
          {visible.map((t) => (
            <Marker
              key={t.id}
              position={[t.lat, t.lng]}
              icon={trainIcon(t.type, t.bearing ?? 0, selected === t.id)}
              eventHandlers={{ click: () => setSelected(t.id) }}
            >
              <Popup>
                <div className="text-[12px] leading-relaxed">
                  <strong>{t.name}</strong>
                  <br />
                  {t.code} · {TYPE_LABEL[t.type] ?? t.type}
                  <br />
                  {t.prev} → {t.next}
                  {t.next_at ? ` (${t.next_at})` : ''}
                  <br />
                  Progres {t.progress}%
                </div>
              </Popup>
            </Marker>
          ))}
          {gps?.krl.trains.map((k) => (
            <Marker
              key={`gps-krl-${k.code}-${k.route}`}
              position={[k.lat, k.lng]}
              icon={gpsIcon('#22C55E', true)}
              zIndexOffset={1000}
            >
              <Popup>
                <div className="text-[12px] leading-relaxed">
                  <strong>KRL {k.code}</strong>
                  <span className="ml-1 rounded bg-green-500/15 px-1 text-[10px] font-semibold text-green-600">GPS</span>
                  <br />
                  {k.route}
                  <br />
                  {k.state === 'DI' ? `Di ${k.at ?? '-'}` : `Menuju ${k.next ?? '-'}`}
                  {k.eta ? ` · ETA ${k.eta}` : ''}
                  <br />
                  Sumber: Access by KAI
                </div>
              </Popup>
            </Marker>
          ))}
          {tjOn &&
            zoom >= 11 &&
            gps?.transjakarta.vehicles
              .filter((v) => v.lat > -7 && v.lat < -6 && v.lng > 106 && v.lng < 107.2)
              .map((v) => (
                <Marker key={`gps-tj-${v.id}`} position={[v.lat, v.lng]} icon={gpsIcon('#F97316', false)} zIndexOffset={500}>
                  <Popup>
                    <div className="text-[12px] leading-relaxed">
                      <strong>{v.id}</strong>
                      <span className="ml-1 rounded bg-orange-500/15 px-1 text-[10px] font-semibold text-orange-600">GPS</span>
                      <br />
                      Koridor {v.route}
                      {v.speed != null ? ` · ${v.speed} km/j` : ''}
                      <br />
                      {v.head}
                    </div>
                  </Popup>
                </Marker>
              ))}
        </MapContainer>
      </div>

      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 px-1 text-[11px]">
        <span className="flex items-center gap-1.5 text-muted">
          <span className="h-[2px] w-4 rounded-full bg-slate-400" />
          Jaringan rel
        </span>
        {types.filter((t) => t !== 'Semua').map((k) => (
          <span key={k} className="flex items-center gap-1.5 text-muted">
            <span className="h-2 w-3.5 rounded-[1px]" style={{ background: TYPE_COLOR[k] ?? '#CBD5E1' }} />
            {TYPE_LABEL[k] ?? k}
            <span className="tabular-nums opacity-60">{counts[k] ?? 0}</span>
          </span>
        ))}
        <span className="flex items-center gap-1.5 text-muted">
          <span className="h-2.5 w-2.5 rounded-full bg-[#22C55E] ring-2 ring-[#22C55E]/30" />
          GPS KRL
          <span className="tabular-nums opacity-60">{gps?.krl.count ?? 0}</span>
        </span>
        <span className="flex items-center gap-1.5 text-muted">
          <span className={`h-2.5 w-2.5 rounded-full ${tjOn ? 'bg-[#F97316] ring-2 ring-[#F97316]/30' : 'border border-dashed border-[var(--muted-foreground)]'}`} />
          GPS TransJakarta
          <span className="tabular-nums opacity-60">{tjOn ? gps?.transjakarta.count ?? 0 : 'off'}</span>
        </span>
      </div>

      <div className="mt-5 overflow-hidden rounded-xl border border-[var(--border)]">
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full text-left text-[12.5px]">
            <thead className="sticky top-0 bg-[var(--card)] text-[11px] uppercase tracking-wide text-[var(--muted-foreground)]">
              <tr>
                <th className="px-3 py-2 font-semibold">Kode</th>
                <th className="px-3 py-2 font-semibold">Nama Kereta</th>
                <th className="px-3 py-2 font-semibold">Jenis</th>
                <th className="px-3 py-2 font-semibold">Relasi</th>
                <th className="px-3 py-2 font-semibold">Posisi</th>
                <th className="px-3 py-2 font-semibold">Berikutnya</th>
                <th className="px-3 py-2 text-right font-semibold">Progres</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((t) => (
                <tr
                  key={t.id}
                  onClick={() => {
                    setSelected(t.id);
                    setTarget([t.lat, t.lng]);
                  }}
                  className="cursor-pointer border-t border-[var(--border)] hover:bg-[var(--accent)]/40"
                >
                  <td className="px-3 py-2 font-mono text-[11.5px]">{t.code}</td>
                  <td className="px-3 py-2 font-medium">{t.name}</td>
                  <td className="px-3 py-2">
                    <span
                      className="rounded px-1.5 py-0.5 text-[10.5px] font-semibold"
                      style={{ background: `${TYPE_COLOR[t.type] ?? '#CBD5E1'}22`, color: TYPE_COLOR[t.type] ?? '#CBD5E1' }}
                    >
                      {TYPE_LABEL[t.type] ?? t.type}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-[var(--muted-foreground)]">{t.relation}</td>
                  <td className="px-3 py-2 text-[11.5px]">{t.prev}</td>
                  <td className="px-3 py-2 text-[11.5px]">
                    {t.next}
                    {t.next_at ? <span className="ml-1 tabular-nums opacity-60">{t.next_at}</span> : null}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{t.progress}%</td>
                </tr>
              ))}
              {!visible.length && (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-[var(--muted-foreground)]">
                    {loading ? 'Memuat data kereta…' : 'Tidak ada kereta pada filter ini.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
