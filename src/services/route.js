/**
 * In-app route guidance: fetches a road (or footpath) route from
 * uaeangler.com and works out, from each GPS fix, where the angler is on it,
 * the next turn, what is left, and whether they have left the route.
 */
import { API_BASE } from '../config';
import { t } from '../i18n';

/** Fetches a route; resolves to null when there is none (the compass then guides). */
export async function fetchRoute(from, to, mode = 'car') {
  const q = p => `${p.latitude.toFixed(6)},${p.longitude.toFixed(6)}`;
  try {
    const res = await fetch(`${API_BASE}/api/route?from=${q(from)}&to=${q(to)}&mode=${mode}`);
    if (!res.ok) return null;
    const r = await res.json();
    if (!Array.isArray(r.geometry) || r.geometry.length < 2) return null;
    const pts = r.geometry.map(([latitude, longitude]) => ({ latitude, longitude }));
    // Distance along the route to each point, so progress is a simple lookup.
    const along = [0];
    for (let i = 1; i < pts.length; i++) along.push(along[i - 1] + metresBetween(pts[i - 1], pts[i]));
    const steps = (r.steps ?? []).map(s => ({ ...s, at: nearestIndex({ latitude: s.lat, longitude: s.lon }, pts) }))
      .map(s => ({ ...s, alongM: along[s.at] }));
    return { mode: r.mode, distance: r.distance, duration: r.duration, pts, along, steps, endGap: r.end_gap ?? 0, attribution: r.attribution };
  } catch {
    return null;
  }
}

export function metresBetween(a, b) {
  const rad = Math.PI / 180, dLat = (b.latitude - a.latitude) * rad, dLon = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

function nearestIndex(p, pts) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < pts.length; i++) { const d = metresBetween(p, pts[i]); if (d < bestD) { bestD = d; best = i; } }
  return best;
}

/**
 * Where a position is on the route: metres from the route, metres travelled
 * along it, the next manoeuvre and metres to it, and metres left.
 * `from` is the last known segment index, so the search only looks ahead.
 */
export function progressOn(route, pos, from = 0) {
  const near = progressFrom(route, pos, Math.max(0, from - 5), Math.min(route.pts.length - 1, from + 400));
  // After a GPS gap (a tunnel, the app in the background) look along the whole route.
  return near.offRouteM > 200 ? progressFrom(route, pos, 0, route.pts.length - 1) : near;
}

function progressFrom(route, pos, startAt, end) {
  const { pts, along } = route;
  let best = { i: startAt, off: Infinity, alongM: along[startAt] };
  const x = p => p.longitude * Math.cos(pos.latitude * Math.PI / 180) * 111320, y = p => p.latitude * 110540;
  const px = x(pos), py = y(pos);
  for (let i = startAt; i < end; i++) {
    const ax = x(pts[i]), ay = y(pts[i]), bx = x(pts[i + 1]), by = y(pts[i + 1]);
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    const u = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
    const off = Math.hypot(px - (ax + u * dx), py - (ay + u * dy));
    if (off < best.off) best = { i, off, alongM: along[i] + u * Math.sqrt(len2) };
  }
  const total = along[along.length - 1];
  const next = route.steps.find(s => s.alongM > best.alongM + 5 && s.type !== 'depart') ?? null;
  const after = next ? route.steps.find(s => s.alongM > next.alongM + 5) ?? null : null;
  return {
    index: best.i,
    offRouteM: best.off,
    leftM: Math.max(0, total - best.alongM),
    next,
    toNextM: next ? Math.max(0, next.alongM - best.alongM) : null,
    after,
  };
}

/** Degrees to turn the manoeuvre arrow (0 = straight up). */
export function stepAngle(step) {
  if (!step) return 0;
  if (step.type === 'arrive') return 0;
  return ({ left: -90, right: 90, 'slight left': -40, 'slight right': 40, 'sharp left': -135, 'sharp right': 135, uturn: 180, straight: 0 })[step.modifier] ?? 0;
}

const MOD_KEY = { left: 'left', right: 'right', 'slight left': 'slight_left', 'slight right': 'slight_right', 'sharp left': 'sharp_left', 'sharp right': 'sharp_right', uturn: 'uturn', straight: 'straight' };

/** The manoeuvre in words, in the app's language. */
export function stepText(step, arriveKey = 'route.arrive') {
  if (!step) return '';
  const road = step.ref && step.name ? `${step.name} (${step.ref})` : step.name || step.ref || '';
  const mod = MOD_KEY[step.modifier] ?? 'straight';
  let action;
  switch (step.type) {
    case 'arrive': return t(arriveKey);
    case 'roundabout': case 'rotary': case 'roundabout turn':
      action = step.exit ? t('route.roundabout_exit', { n: step.exit }) : t('route.roundabout'); break;
    case 'fork': action = t(/left/.test(step.modifier ?? '') ? 'route.keep_left' : 'route.keep_right'); break;
    case 'on ramp': case 'off ramp': action = t(/left/.test(step.modifier ?? '') ? 'route.ramp_left' : /right/.test(step.modifier ?? '') ? 'route.ramp_right' : 'route.ramp'); break;
    case 'merge': action = t('route.merge'); break;
    case 'end of road': action = t(/left/.test(step.modifier ?? '') ? 'route.end_left' : 'route.end_right'); break;
    case 'new name': case 'continue': action = mod === 'straight' ? t('route.continue') : t(`route.${mod}`); break;
    default: action = t(`route.${mod}`);
  }
  return road ? t('route.onto', { action, road }) : action;
}

/** "300 m" / "1.2 km", rounded the way sat-navs say it. */
export function fmtMetres(m) {
  if (m == null) return '';
  if (m < 50) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  if (m < 1000) return `${Math.round(m / 50) * 50} m`;
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
}
