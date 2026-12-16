import { Hono } from 'hono';

const SRC_CACHE = 'https://168railway.com/api-cache/simulation/trains.json';
const SRC_ROUTES = 'https://168railway.com/api-cache/simulation/routes.json';
const SRC_KRL = 'https://168railway.com/krl-live/snapshot.json';
const SRC_TJ = 'https://168railway.com/tj-live/snapshot.json';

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

// Jadwal GAPEKA harian; snapshot GPS berubah tiap beberapa detik
const SCHEDULE_TTL_MS = 10 * 60_000;
const GPS_TTL_MS = 4_000;

function wibDayMs() {
  const wib = new Date(Date.now() + 7 * 3600_000);
  return wib.getUTCHours() * 3600_000 + wib.getUTCMinutes() * 60_000 + wib.getUTCSeconds() * 1000;
}

function bearingOf(a, b) {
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
        bearing: bearingOf(a, b),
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

// Cache lewat Cache API edge supaya terbagi antar isolate, bukan per memori isolate.
// Pola stale-while-revalidate: data lama langsung dikirim, refresh jalan di belakang.
const EDGE_PREFIX = 'https://sarpras.internal/upstream/';
const pendingRefresh = new Map();

async function edgeCached(key, ttlMs, load) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const req = new Request(EDGE_PREFIX + key);
  const hit = cache ? await cache.match(req) : null;
  const age = hit ? Date.now() - Number(hit.headers.get('x-cached-at') || 0) : Infinity;

  if (hit && age < ttlMs) return { body: await hit.json(), stale: false };

  let refresh = pendingRefresh.get(key);
  if (!refresh) {
    refresh = load()
      .then(async (body) => {
        if (cache) {
          const res = new Response(JSON.stringify(body), {
            headers: { 'content-type': 'application/json', 'x-cached-at': String(Date.now()) },
          });
          await cache.put(req, res);
        }
        return body;
      })
      .finally(() => pendingRefresh.delete(key));
    pendingRefresh.set(key, refresh);
  }

  if (hit) {
    refresh.catch(() => {});
    return { body: await hit.json(), stale: true };
  }
  return { body: await refresh, stale: false };
}

async function getSchedule() {
  const { body } = await edgeCached('schedule', SCHEDULE_TTL_MS, () => fetchJson(SRC_CACHE));
  return body;
}

// Snapshot GPS: array posisi, field dipetakan lewat kunci `f`
function decodeSnapshot(list, fields, keys) {
  const out = [];
  for (const row of list ?? []) {
    const o = {};
    for (const k of keys) {
      const i = fields.indexOf(k);
      if (i >= 0) o[k] = row[i];
    }
    out.push(o);
  }
  return out;
}

async function getGps(kind) {
  const url = kind === 'krl' ? SRC_KRL : SRC_TJ;
  const { body, stale } = await edgeCached('gps-' + kind, GPS_TTL_MS, () => fetchJson(url));
  const fields = body.f ?? [];
  const list =
    kind === 'krl'
      ? decodeSnapshot(body.trains, fields, ['train', 'lat', 'lon', 'at', 'next', 'route', 'state', 'prog', 'eta'])
      : decodeSnapshot(body.vehicles, fields, ['id', 'lat', 'lon', 'route', 'trip', 'brg', 'spd', 'head']);
  return { list, at: Date.now(), ts: body.ts, source: body.source, fresh: !stale };
}

export function liveRoutes() {
  const r = new Hono();

  r.get('/trains', async (c) => {
    let sched;
    try {
      sched = await getSchedule();
    } catch (err) {
      return c.json({ error: err.message ?? 'Gagal memuat jadwal' }, 502);
    }

    const t = wibDayMs();
    const out = [];
    for (const tr of sched?.data ?? []) {
      const pos = positionAt(tr.paths, t, tr.is_overnight);
      if (!pos) continue;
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
        gps: false,
      });
    }

    out.sort((a, b) => a.name.localeCompare(b.name));

    c.header('Cache-Control', 'no-store');
    return c.json({
      generated_at: sched?.generated_at ?? null,
      fetched_at: new Date().toISOString(),
      total_scheduled: sched?.total_trains ?? 0,
      running: out.length,
      gps_count: 0,
      trains: out,
      source: '168railway.com',
    });
  });

  // GPS asli: KRL Access by KAI + TransJakarta
  // `tj=0` melewati snapshot TransJakarta: 3900 kendaraan ~400 KB per poll,
  // cukup berat kalau klien tidak memintanya.
  r.get('/gps', async (c) => {
    try {
      const wantTj = c.req.query('tj') !== '0';
      const [krl, tj] = await Promise.all([getGps('krl'), wantTj ? getGps('tj') : Promise.resolve({ list: [], ts: null, source: null })]);
      c.header('Cache-Control', 'no-store');
      return c.json({
        fetched_at: new Date().toISOString(),
        krl: {
          ts: krl.ts ?? null,
          source: krl.source ?? null,
          count: krl.list.length,
          age_ms: Date.now() - krl.at,
          trains: krl.list
            .filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lon))
            .map((x) => ({
              code: x.train,
              route: x.route,
              lat: x.lat,
              lng: x.lon,
              at: x.at,
              next: x.next,
              state: x.state,
              progress: x.prog,
              eta: x.eta,
            })),
        },
        transjakarta: {
          enabled: wantTj,
          ts: tj.ts ?? null,
          source: tj.source ?? null,
          count: tj.list.length,
          vehicles: tj.list
            .filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lon))
            .map((x) => ({
              id: x.id,
              route: x.route,
              lat: x.lat,
              lng: x.lon,
              bearing: x.brg,
              speed: x.spd,
              head: x.head,
            })),
        },
      });
    } catch (err) {
      return c.json({ error: err.message ?? 'Gagal memuat GPS' }, 502);
    }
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
