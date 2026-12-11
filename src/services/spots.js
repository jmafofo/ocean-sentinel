/**
 * The spot guide: every spot on uaeangler.com, including the ones anglers
 * added and we approved, in the app's language. A copy is kept on the phone
 * so the guide and the compass still work out of signal range; the few spots
 * built into the app are the last fallback.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE } from '../config';
import { getLanguage } from '../i18n';
import { topSpots } from '../data/topSpots';

const CACHE_KEY = 'spot-guide-v1';
const FRESH_MS = 6 * 60 * 60 * 1000;

let memory = null; // { lang, at, spots }

/** Distance in km between two points. */
export function kmBetween(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad, dLon = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

const bundled = () => topSpots.map(s => ({
  ...s, confirmed: true, community: false, accessType: '', accessLabel: '', byBoat: /boat access only/i.test(s.description),
  access: '', bestTime: '', facilities: [], tips: '', photoUrl: null, parking: null, aliases: [],
}));

/** A spot from the website, in the shape the screens use. */
function fromApi(s) {
  return {
    id: s.slug,
    name: s.name,
    emirate: s.emirate,
    latitude: s.latitude,
    longitude: s.longitude,
    description: s.description || '',
    targetSpecies: s.species ?? [],
    accessType: s.access_type || '',
    accessLabel: s.access_label || s.access_type || '',
    byBoat: !!s.by_boat,
    access: s.access || '',
    bestTime: s.best_time || '',
    facilities: s.facilities ?? [],
    tips: s.tips || '',
    confirmed: s.confirmed !== false,
    community: !!s.community,
    photoUrl: s.photo_url || null,
    parking: s.parking && Number.isFinite(s.parking.latitude) ? s.parking : null,
    url: s.url,
    // Keys of the app's older built-in spots at the same place, so "go fishing" alerts set before still match.
    aliases: topSpots.filter(b => b.id !== s.slug && kmBetween(b, s) < 1.5).map(b => b.id),
  };
}

/** The guide as last saved on this phone, or the built-in spots. Fast; never touches the network. */
export async function getCachedSpots() {
  const lang = getLanguage();
  if (memory?.lang === lang) return memory.spots;
  try {
    const raw = await AsyncStorage.getItem(`${CACHE_KEY}:${lang}`);
    if (raw) {
      const saved = JSON.parse(raw);
      if (Array.isArray(saved.spots) && saved.spots.length) {
        memory = { lang, at: saved.at, spots: saved.spots };
        return memory.spots;
      }
    }
  } catch { /* fall through to the built-in list */ }
  return bundled();
}

/**
 * The guide from the website. Returns the saved copy when it is recent
 * (unless force), and the saved or built-in copy when offline.
 */
export async function refreshSpots({ force = false } = {}) {
  const lang = getLanguage();
  const cached = await getCachedSpots();
  if (!force && memory?.lang === lang && Date.now() - memory.at < FRESH_MS) return cached;
  try {
    const res = await fetch(`${API_BASE}/api/spots?lang=${encodeURIComponent(lang)}`);
    if (!res.ok) return cached;
    const data = await res.json();
    const spots = (data.spots ?? []).filter(s => Number.isFinite(s.latitude) && Number.isFinite(s.longitude)).map(fromApi);
    if (!spots.length) return cached;
    memory = { lang, at: Date.now(), spots };
    AsyncStorage.setItem(`${CACHE_KEY}:${lang}`, JSON.stringify(memory)).catch(() => {});
    return spots;
  } catch {
    return cached;
  }
}

/** A spot by its key, including the keys of the app's older built-in spots. */
export async function findSpotByKey(key) {
  if (!key) return null;
  const spots = await getCachedSpots();
  return spots.find(s => s.id === key) ?? spots.find(s => s.aliases?.includes(key))
    ?? bundled().find(s => s.id === key) ?? null;
}

/** The known spot nearest a point, with its distance in km, or null when none is within maxKm. */
export function nearestSpot(point, spots, maxKm = 2) {
  let best = null;
  for (const s of spots) {
    const km = kmBetween(point, s);
    if (km <= maxKm && (!best || km < best.km)) best = { spot: s, km };
  }
  return best;
}

/** Forget the saved guide so the next load fetches it again (after adding a spot, or changing language). */
export function invalidateSpots() { memory = null; }
