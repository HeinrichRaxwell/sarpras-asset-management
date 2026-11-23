import { Hono } from 'hono';

const SRC_TRAINS = 'https://168railway.com/api/web/simulation/trains';
const SRC_REGION = 'https://168railway.com/api/web/simulation/trains-region';
const SRC_ROUTES = 'https://168railway.com/api/web/simulation/routes';

const UA_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
  Referer: 'https://168railway.com/',
  Origin: 'https://168railway.com',
  'Sec-Fetch-Dest': 'empty',
  'Sec-Fetch-Mode': 'cors',
  'Sec-Fetch-Site': 'same-origin',
  'sec-ch-ua': '"Chromium";v="130", "Google Chrome";v="130", "Not?A_Brand";v="99"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"Windows"',
};

// Jadwal GAPEKA hanya berubah sekali sehari; posisi dihitung ulang tiap request
// dari jadwal ter-cache sehingga klien aman polling 3 detik.
const RAW_TTL_MS = 10 * 60_000;
let cache = { at: 0, trains: null, region: null };

function wibDayMs() {
  const wib = new Date(Date.now() + 7 * 3600_000);
  return (
    wib.getUTCHours() * 3600_000 +
    wib.getUTCMinutes() * 60_000 +
    wib.getUTCSeconds() * 1000
  );
}

function bearing(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const y = Math.sin(toRad(b.lng - a.lng)) * Math.cos(toRad(b.lat));
  const x =
    Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) -
    Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lng - a.lng));
  return (Math.atan2(y, x) * 180) / Math.PI;
}

function positionAt(paths, t, overnight) {
  if (!Array.isArray(paths) || paths.length < 2) return null;
  const dep = paths[0].depart_ms ?? paths[0].arriv_ms;
  const arr = paths[paths.length - 1].arriv_ms ?? paths[paths.length - 1].depart_ms;
  if (dep == null || arr == null) return null;

  const inside = overnight ? t >= dep || t <= arr : t >= dep && t <= arr;
  if (!inside) return null;

  for (let i = 0; i < paths.length - 1; i++) {
    const a = paths[i];
    const b = paths[i + 1];
    const d = a.depart_ms ?? a.arriv_ms;
    const r = b.arriv_ms ?? b.depart_ms;
    if (d == null || r == null || r <= d) continue;
    if (t >= d && t <= r) {
      const f = (t - d) / (r - d);
      return {
        lat: a.lat + (b.lat - a.lat) * f,
        lng: a.lng + (b.lng - a.lng) * f,
        bearing: bearing(a, b),
        prev: a.st_name,
        next: b.st_name,
        next_at: b.usr_arriv,
        progress: Math.round(((i + f) / (paths.length - 1)) * 100),
      };
    }
  }
  return null;
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: UA_HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function getSource() {
  const now = Date.now();
  if (cache.trains && now - cache.at < RAW_TTL_MS) return { ...cache, stale: false };
  try {
    const [trains, region] = await Promise.all([fetchJson(SRC_TRAINS), fetchJson(SRC_REGION)]);
    cache = { at: now, trains, region };
    return { ...cache, stale: false };
  } catch (err) {
    if (cache.trains) return { ...cache, stale: true };
    throw err;
  }
}

export function liveRoutes() {
  const r = new Hono();

  r.get('/trains', async (c) => {
    let src;
    try {
      src = await getSource();
    } catch (err) {
      return c.json({ error: err.message ?? 'Gagal menghubungi sumber data' }, 502);
    }

    const t = wibDayMs();
    const out = [];
    const seen = new Set();

    const push = (list, origin) => {
      for (const tr of list ?? []) {
        const pos = positionAt(tr.paths, t, tr.is_overnight);
        if (!pos) continue;
        const key = `${tr.tr_id}:${origin}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          id: tr.tr_id,
          code: tr.tr_cd,
          name: tr.tr_name,
          type: tr.tr_type ?? 'lain',
          relation: tr.relation,
          lat: Number(pos.lat.toFixed(6)),
          lng: Number(pos.lng.toFixed(6)),
          bearing: Math.round(pos.bearing),
          prev: pos.prev,
          next: pos.next,
          next_at: pos.next_at,
          progress: pos.progress,
          scope: origin,
        });
      }
    };

    // regional dulu (Jabodetabek, 2512 jadwal) lalu nasional (569 jadwal antarkota)
    push(src.region?.data, 'region');
    push(src.trains?.data, 'nasional');

    out.sort((a, b) => a.name.localeCompare(b.name));

    c.header('Cache-Control', 'no-store');
    if (src.stale) c.header('X-Stale', '1');
    return c.json({
      generated_at: src.region?.generated_at ?? src.trains?.generated_at ?? null,
      fetched_at: new Date().toISOString(),
      region: src.region?.region?.name ?? null,
      live_gps: src.trains?.live_gps_count ?? 0,
      total_scheduled: (src.trains?.total_trains ?? 0) + (src.region?.total_trains ?? 0),
      tier: src.trains?.tier ?? null,
      running: out.length,
      trains: out,
      source: '168railway.com',
    });
  });

  r.get('/routes', async (c) => {
    try {
      const body = await fetchJson(SRC_ROUTES);
      return c.json({
        generated_at: body.generated_at,
        total_routes: body.total_routes ?? 0,
        routes: body.data ?? {},
        source: '168railway.com',
      });
    } catch (err) {
      return c.json({ error: err.message ?? 'Gagal memuat rute' }, 502);
    }
  });

  return r;
}
