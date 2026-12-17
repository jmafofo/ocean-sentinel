import { getLanguage, t } from '../i18n';
import { allowanceError } from './premium';
/**
 * UAE Angler API Service
 *
 * All network calls to uaeangler.com go through here.
 * Every request automatically attaches the stored Bearer token.
 * On 401, the session is refreshed once before giving up.
 */

import * as ImageManipulator from 'expo-image-manipulator';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE, SPECIES_CACHE_KEY, SPECIES_CACHE_VERSION } from '../config';
import { getToken, refreshSession, logout } from './auth';

// ── Internal fetch wrapper ────────────────────────────────────────────────────

// Shared refresh Promise — concurrent 401s all await the same in-flight
// refresh instead of triggering independent refresh calls or being silently
// dropped. Set to null when the refresh completes (success or failure).
let _refreshPromise = null;

async function apiFetch(path, options = {}, retry = true) {
  const token = await getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    // The server answers AI requests (fish ID, assistant, pollution) in this language.
    'X-App-Language': getLanguage(),
    ...options.headers,
  };
  // A header set to undefined is dropped (multipart uploads let fetch set the boundary).
  for (const k of Object.keys(headers)) if (headers[k] === undefined) delete headers[k];

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  } catch (networkErr) {
    // fetch() itself throws when there is no network connection
    console.warn(`[API] Network error on ${path}:`, networkErr.message);
    throw new Error(t('errors.no_internet'));
  }

  // Auto-refresh on 401 — all concurrent callers share one refresh attempt
  if (res.status === 401 && retry) {
    if (!_refreshPromise) {
      _refreshPromise = refreshSession().finally(() => { _refreshPromise = null; });
    }
    try {
      await _refreshPromise;
      return apiFetch(path, options, false); // retry once with new token
    } catch {
      await logout();
      throw new Error('SESSION_EXPIRED');
    }
  }

  return res;
}

// ── Account ───────────────────────────────────────────────────────────────────

/**
 * Delete the signed-in member's account (Apple 5.1.1(v)).
 * Returns { deleted: true } or { deleted: false, pending: true, message }.
 */
export async function deleteAccount() {
  const res = await apiFetch('/api/account/delete', { method: 'POST', body: JSON.stringify({ confirm: 'DELETE' }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok && res.status !== 202) throw new Error(body.error ?? `Could not delete the account (HTTP ${res.status})`);
  return body;
}

/** Report a feed post or comment for review by UAEAngler. */
export async function reportContent(targetType, targetId, category, reason) {
  const res = await apiFetch('/api/forum/report', {
    method: 'POST',
    body: JSON.stringify({ target_type: targetType, target_id: targetId, category, ...(reason ? { reason } : {}) }),
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 409) return { already: true };
  if (!res.ok) throw new Error(body.error ?? t('errors.report_failed'));
  return body;
}

/** Block a member: their posts and comments are hidden from you. */
export async function blockUser(userId) {
  const res = await apiFetch('/api/blocks', { method: 'POST', body: JSON.stringify({ user_id: userId }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? t('errors.block_failed'));
  return body;
}

/** Ids of members you have blocked. */
export async function fetchBlockedIds() {
  const res = await apiFetch('/api/blocks');
  if (!res.ok) return [];
  const body = await res.json().catch(() => ({}));
  return (body.blocks ?? []).map((b) => b.blocked_id);
}

// ── Species ───────────────────────────────────────────────────────────────────

/**
 * Fetch and cache the full UAE species catalogue.
 * Returns cached data if the version matches — so works fully offline
 * after the first successful fetch.
 */
export async function getSpecies() {
  // Try cache first
  try {
    const cached = await AsyncStorage.getItem(SPECIES_CACHE_KEY);
    if (cached) {
      const { version, species } = JSON.parse(cached);
      if (version === SPECIES_CACHE_VERSION) return species;
    }
  } catch {}

  // Fetch fresh
  const res = await apiFetch('/api/species');
  if (!res.ok) throw new Error(t('errors.species_list'));
  const { species, version } = await res.json();

  // Cache for offline use
  try {
    await AsyncStorage.setItem(
      SPECIES_CACHE_KEY,
      JSON.stringify({ version, species })
    );
  } catch {}

  return species;
}

// ── Identification ────────────────────────────────────────────────────────────

/**
 * Identify a fish photo via the uaeangler.com API (Claude Sonnet Vision).
 * All identification traffic is routed through the server — no direct client
 * Anthropic calls — to keep API keys out of the app bundle.
 *
 * @param {string} imageUri — local file URI from camera / gallery
 * @param {{ latitude: number, longitude: number }|null} location — GPS capture location
 * @returns {Promise<Array>} — results array compatible with IdentificationScreen
 *   [{ species, confidence: number, rank: number, key_features?, lowConfidence?, unnamed_key? }]
 */
export async function identifyFish(imageUri, location = null) {
  // Resize to 1024px wide for better structural detail; higher quality preserves fin/snout edges
  const resized = await ImageManipulator.manipulateAsync(
    imageUri,
    [{ resize: { width: 1024 } }],
    { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG, base64: true }
  );

  const payload = {
    imageBase64: resized.base64,
    mimeType: 'image/jpeg',
    ...(location ? { latitude: location.latitude, longitude: location.longitude } : {}),
  };

  // Use apiFetch so we get auto-refresh on expired tokens.
  // /api/identify accepts unauthenticated requests, but if the user is logged
  // in we send the token so the catch can be linked to their account.
  let res;
  try {
    res = await apiFetch('/api/identify', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch (err) {
    // apiFetch already throws 'SESSION_EXPIRED' after refresh fails,
    // or 'No internet connection' for network errors.
    throw err;
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    if (res.status === 402 || (res.status === 429 && errBody.allowanceUsed)) {
      // The free allowance (or Premium's fair-use limit) is used for this
      // period. Premium is paid on uaeangler.com and read from the account on
      // every request, so it switches on here as soon as payment is received.
      throw allowanceError(errBody);
    }
    const msg = errBody.error ?? t('errors.identify_failed', { status: res.status });
    throw new Error(msg);
  }

  const data = await res.json();
  const results = mapIdentifyResults(data);
  // The identify id lets the catch be logged with the server's audited species;
  // discovery flags a fish not in the UAE database (new record or possibly invasive).
  const extra = { identifyId: data.identify_id ?? null, discovery: normaliseDiscovery(data.discovery) };
  return results.map(r => ({ ...r, ...extra }));
}

function normaliseDiscovery(d) {
  if (!d || (d.kind !== 'new_to_database' && d.kind !== 'possible_invasive')) return null;
  return { kind: d.kind, reportId: d.report_id ?? null, species: d.species ?? null, scientificName: d.scientific_name ?? null };
}

function mapIdentifyResults(data) {
  // Prefer server-provided confidence_pct; fall back to string→number mapping
  const CONFIDENCE_MAP = { high: 0.85, medium: 0.60, low: 0.25 };

  // ── Multi-candidate response (updated API) ──────────────────────
  if (data.status === 'identified' && Array.isArray(data.candidates) && data.candidates.length > 0) {
    return data.candidates.map((c, idx) => ({
      species:       normaliseSpecies(c.species),
      confidence:    c.confidence_pct ?? CONFIDENCE_MAP[c.confidence] ?? 0.25,
      rank:          idx + 1,
      key_features:  c.key_features ?? null,
      reasoning:     c.reasoning ?? null,
      locationContext: data.location_context ?? null,
      imageQuality:  data.image_quality ?? null,
    }));
  }

  // ── Single-candidate fallback (older API or edge case) ──────────
  if (data.status === 'identified' && data.species) {
    const confidenceNum = data.confidence_pct ?? CONFIDENCE_MAP[data.confidence] ?? 0.25;
    return [{ species: normaliseSpecies(data.species), confidence: confidenceNum, rank: 1 }];
  }

  // ── Unnamed — no match in UAE database ─────────────────────────
  const confidenceNum = data.confidence_pct ?? CONFIDENCE_MAP[data.confidence] ?? 0.25;
  const unnamedSpecies = {
    id:                 data.unnamed_key,
    name:               t('species.unidentified'),
    scientificName:     'Species incertae sedis',
    description:        data.reasoning ?? t('species.unidentified_desc'),
    conservationStatus: 'Not Evaluated',
    dangerLevel:        'none',
    edibility:          t('common.unknown'),
    habitat:            t('common.unknown'),
    unnamed_key:        data.unnamed_key,
  };

  return [{
    species:        unnamedSpecies,
    confidence:     confidenceNum,
    rank:           1,
    lowConfidence:  true,
    unnamed_key:    data.unnamed_key,
    locationContext: data.location_context ?? null,
  }];
}

/**
 * Normalise the website's species shape to what the mobile UI expects.
 * Both have id, name, scientificName — this fills any gaps.
 */
function normaliseSpecies(s) {
  // Fish confirmed from anglers' reports carry their own name and description per language.
  const tr = s.translations?.[getLanguage()] ?? null;
  return {
    id:                 s.id ?? s.slug,
    // A fish not in the database yet has no page of its own until it is confirmed.
    slug:               s.provisional ? null : (s.slug ?? null),
    provisional:        Boolean(s.provisional),
    name:               tr?.name || s.name,
    scientificName:     s.scientificName,
    localName:          s.localName ?? '',
    description:        tr?.description || (s.description ?? ''),
    habitat:            s.habitat ?? '',
    conservationStatus: s.conservationStatus ?? 'Not Evaluated',
    dangerLevel:        s.dangerLevel ?? 'none',
    edibility:          s.edibility ?? 'Unknown',
    maxSizeCm:          s.maxSizeCm,
    maxWeightKg:        s.maxWeightKg,
    coast:              s.coast,
    regions:            s.regions ?? [],
    discovered:         Boolean(s.discovered),
    discoveryStatus:    s.status ?? null,
  };
}

// ── Photo uploads ─────────────────────────────────────────────────────────────

/** Shrink to 1600 px JPEG (drops EXIF) and build a multipart body. */
async function photoForm(uri, fields = {}) {
  const small = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1600 } }], {
    compress: 0.85, format: ImageManipulator.SaveFormat.JPEG,
  });
  const form = new FormData();
  form.append('file', { uri: small.uri, name: 'photo.jpg', type: 'image/jpeg' });
  for (const [k, v] of Object.entries(fields)) if (v != null && v !== '') form.append(k, String(v));
  return form;
}

/**
 * multipart request through apiFetch: drop the JSON content type so fetch sets
 * the multipart boundary itself.
 */
async function postForm(path, form) {
  return apiFetch(path, { method: 'POST', body: form, headers: { 'Content-Type': undefined } });
}

/** Upload a catch photo; returns its public URL. */
export async function uploadCatchPhoto(uri) {
  const res = await postForm('/api/uploads/catch-photo', await photoForm(uri));
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? t('errors.photo_upload'));
  }
  const data = await res.json();
  return data.url;
}

/** Send a photo of a fishing spot for review. */
export async function uploadSpotPhoto({ uri, spot, caption }) {
  // The spot's own position: the server files the photo under the website spot nearest to it.
  const form = await photoForm(uri, {
    spot_key: spot.id,
    spot_name: spot.name,
    latitude: spot.latitude,
    longitude: spot.longitude,
    caption: caption?.trim() || undefined,
  });
  const res = await postForm('/api/spot-photos', form);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? t('errors.photo_upload'));
  }
  return res.json();
}

/** Approved community photos of a spot. */
export async function fetchSpotPhotos(spotKey) {
  try {
    const res = await apiFetch(`/api/spot-photos?spot_key=${encodeURIComponent(spotKey)}`);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.photos) ? data.photos : [];
  } catch {
    return [];
  }
}

// ── Catches ───────────────────────────────────────────────────────────────────

/**
 * Submit a catch record to uaeangler.com.
 */
export async function submitCatch(catchData) {
  const res = await apiFetch('/api/catches', {
    method: 'POST',
    // Preserve caller-supplied source (e.g. 'ocean_sentinel'), fall back to 'app'
    body: JSON.stringify({ source: 'app', ...catchData }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? t('errors.submit_catch'));
  }
  return res.json();
}

/**
 * Fetch the user's catch history from uaeangler.com.
 */
export async function fetchCatches({ limit = 50, offset = 0, status } = {}) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (status) params.set('status', status);
  const res = await apiFetch(`/api/catches?${params}`);
  if (!res.ok) throw new Error(t('errors.load_catches'));
  return res.json();
}

/**
 * Update a catch (e.g. curate an unnamed entry).
 */
export async function updateCatch(id, updates) {
  const res = await apiFetch(`/api/catches/${id}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? t('errors.update_catch'));
  }
  return res.json();
}

// ── Community sightings map ───────────────────────────────────────────────────

/**
 * Fetch public community sightings for the map screen.
 * @param {{ bbox?: string, species?: string, since?: string, limit?: number }} opts
 */
export async function fetchCommunitySightings({ bbox, species, since, limit = 500 } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (bbox)    params.set('bbox', bbox);
  if (species) params.set('species', species);
  if (since)   params.set('since', since);

  // Public endpoint — no auth needed, but include token if present for future use
  const res = await apiFetch(`/api/sightings/map?${params}`);
  if (!res.ok) throw new Error(t('errors.load_sightings'));
  return res.json(); // { sightings: [...], count: number }
}

// ── RFID ──────────────────────────────────────────────────────────────────────

/**
 * Look up a scanned RFID tag.
 * @param {string} rfidTag
 */
export async function lookupRFID(rfidTag) {
  const res = await apiFetch('/api/rfid/lookup', {
    method: 'POST',
    body: JSON.stringify({ rfid_tag: rfidTag }),
  });
  if (!res.ok) throw new Error('RFID lookup failed');
  return res.json();
}

/**
 * Register a new RFID tag.
 */
export async function registerRFID({ rfidTag, species, scientificName, firstCatchId, notes }) {
  const res = await apiFetch('/api/rfid/register', {
    method: 'POST',
    body: JSON.stringify({
      rfid_tag:        rfidTag,
      species,
      scientific_name: scientificName,
      first_catch_id:  firstCatchId,
      notes,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? 'RFID registration failed');
  }
  return res.json();
}

// ── Community Feed ────────────────────────────────────────────────────────────

/**
 * Fetch posts from the social feed.
 */
export async function fetchFeedPosts({ limit = 20, cursor } = {}) {
  const params = new URLSearchParams({ limit: String(limit), feed: 'following' });
  if (cursor) params.set('cursor', cursor);
  const res = await apiFetch(`/api/posts?${params}`);
  if (!res.ok) throw new Error(t('errors.load_posts'));
  return res.json();
}

/**
 * Fetch public community catches.
 */
export async function fetchPublicCatches({ limit = 20 } = {}) {
  const params = new URLSearchParams({ limit: String(limit), public: 'true' });
  const res = await apiFetch(`/api/catches?${params}`);
  if (!res.ok) throw new Error(t('errors.load_catches'));
  return res.json();
}

/**
 * Like a post.
 */
export async function likePost(postId) {
  const res = await apiFetch(`/api/posts/${postId}/like`, { method: 'POST' });
  if (!res.ok) throw new Error(t('errors.like'));
  return res.json();
}

/**
 * Unlike a post.
 */
export async function unlikePost(postId) {
  const res = await apiFetch(`/api/posts/${postId}/like`, { method: 'DELETE' });
  if (!res.ok) throw new Error(t('errors.like'));
  return res.json();
}

/**
 * Fetch comments for a post.
 */
export async function fetchPostComments(postId) {
  const res = await apiFetch(`/api/posts/${postId}/comments`);
  if (!res.ok) throw new Error(t('errors.load_comments'));
  return res.json();
}

/**
 * Add a comment to a post.
 */
export async function addPostComment(postId, body) {
  const res = await apiFetch(`/api/posts/${postId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  });
  if (!res.ok) throw new Error(t('errors.add_comment'));
  return res.json();
}

// ── Clubs ─────────────────────────────────────────────────────────────────────

/**
 * Fetch clubs list.
 */
export async function fetchClubs({ filter = 'my' } = {}) {
  const params = new URLSearchParams({ filter });
  const res = await apiFetch(`/api/clubs?${params}`);
  if (!res.ok) throw new Error(t('errors.load_clubs'));
  return res.json();
}

/**
 * Get club detail.
 */
export async function fetchClub(slug) {
  const res = await apiFetch(`/api/clubs/${slug}`);
  if (!res.ok) throw new Error(t('errors.load_club'));
  return res.json();
}

/**
 * Create a club.
 */
export async function createClub({ name, description }) {
  const res = await apiFetch('/api/clubs', {
    method: 'POST',
    body: JSON.stringify({ name, description }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? t('errors.create_club'));
  }
  return res.json();
}

/**
 * Invite a user to a club.
 */
export async function inviteToClub(slug, username) {
  const res = await apiFetch(`/api/clubs/${slug}/members`, {
    method: 'POST',
    body: JSON.stringify({ username }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? t('errors.invite'));
  }
  return res.json();
}

/**
 * Accept invite / join a club.
 */
export async function joinClub(slug) {
  const res = await apiFetch(`/api/clubs/${slug}/join`, { method: 'POST' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? t('errors.join_club'));
  }
  return res.json();
}

/**
 * Fetch club trip posts.
 */
export async function fetchClubPosts(slug) {
  const res = await apiFetch(`/api/clubs/${slug}/posts`);
  if (!res.ok) throw new Error(t('errors.load_club_posts'));
  return res.json();
}

// ── Club settings (owners and admins) ─────────────────────────────────────────
// Errors carry the HTTP status so screens can show their own translated message.
async function clubCall(path, options, fallbackKey) {
  const res = await apiFetch(path, options);
  if (!res.ok) {
    const err = new Error(t(fallbackKey));
    err.status = res.status;
    throw err;
  }
  return res.json();
}

/** Update name, description or visibility ('public' | 'private'). */
export function updateClub(slug, changes) {
  return clubCall(`/api/clubs/${slug}`, { method: 'PATCH', body: JSON.stringify(changes) }, 'errors.club_save');
}

/** All members, including pending invitations (status 'invited'). */
export function fetchClubMembers(slug) {
  return clubCall(`/api/clubs/${slug}/members`, {}, 'errors.club_members');
}

/** Remove a member or cancel an invitation. */
export function removeClubMember(slug, userId) {
  return clubCall(`/api/clubs/${slug}/members/${userId}`, { method: 'DELETE' }, 'errors.club_action');
}

/** Owner only: 'admin' or 'member'. */
export function setClubMemberRole(slug, userId, role) {
  return clubCall(`/api/clubs/${slug}/members/${userId}`, { method: 'PATCH', body: JSON.stringify({ role }) }, 'errors.club_action');
}

/** Owner only. */
export function deleteClub(slug) {
  return clubCall(`/api/clubs/${slug}`, { method: 'DELETE' }, 'errors.club_action');
}

/** Invite by username; errors carry status (404 no such angler, 409 already a member). */
export function inviteClubMember(slug, username) {
  return clubCall(`/api/clubs/${slug}/members`, { method: 'POST', body: JSON.stringify({ username }) }, 'errors.club_action');
}

// ── Trip RSVPs ────────────────────────────────────────────────────────────────

/**
 * RSVP to a trip.
 */
export async function rsvpToTrip(tripId, status) {
  const res = await apiFetch(`/api/trips/${tripId}/rsvp`, {
    method: 'POST',
    body: JSON.stringify({ status }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? t('errors.rsvp'));
  }
  return res.json();
}

// ── Charters ──────────────────────────────────────────────────────────────────

/**
 * Fetch charter directory.
 */
export async function fetchCharters() {
  const res = await apiFetch('/api/charters');
  if (!res.ok) throw new Error(t('errors.load_charters'));
  return res.json();
}

/**
 * Get charter detail.
 */
export async function fetchCharter(slug) {
  const res = await apiFetch(`/api/charters/${slug}`);
  if (!res.ok) throw new Error(t('errors.load_charter'));
  return res.json();
}

// ── Go fishing alerts ─────────────────────────────────────────────────────────

/** Spot keys the signed-in angler follows for "go fishing" alerts. */
export async function getSpotAlerts() {
  const res = await apiFetch('/api/spot-alerts');
  if (!res.ok) return [];
  const data = await res.json();
  return (data.spots ?? []).map(s => s.spot_key);
}

/** Follow or unfollow a spot. Throws with a readable message on failure. */
export async function setSpotAlert(spot, on) {
  const res = on
    ? await apiFetch('/api/spot-alerts', { method: 'POST', body: JSON.stringify({ spot_key: spot.id, name: spot.name, latitude: spot.latitude, longitude: spot.longitude }) })
    : await apiFetch(`/api/spot-alerts?spot=${encodeURIComponent(spot.id)}`, { method: 'DELETE' });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? t('errors.alert_change'));
  }
}

/** The signed-in member's website profile (display name, username). */
export async function getMyProfile() {
  try {
    const res = await apiFetch('/api/profile/me');
    if (!res.ok) return null;
    return (await res.json())?.profile ?? null;
  } catch {
    return null;
  }
}

// ── New spots ─────────────────────────────────────────────────────────────────

/**
 * Suggest a new fishing spot for review. Resolves to { contribution } when
 * sent, or { near: { slug, name, metres } } when a known spot is within
 * 300 m (send again with confirmNew to say it is a different place).
 */
export async function suggestSpot(spot, { confirmNew = false } = {}) {
  const res = await apiFetch('/api/spots/suggest', { method: 'POST', body: JSON.stringify({ ...spot, confirm_new: confirmNew }) });
  const body = await res.json().catch(() => ({}));
  if (res.status === 409 && body.near) return { near: body.near };
  if (!res.ok) throw new Error(body.error ?? t('guide.send_failed'));
  return { contribution: body.contribution };
}

/** The signed-in angler's suggested spots, newest first, with status. */
export async function fetchMySpotSuggestions() {
  const res = await apiFetch('/api/spots/suggest');
  if (!res.ok) return [];
  const body = await res.json().catch(() => ({}));
  return body.contributions ?? [];
}

// ── Chat (direct and group messages, shared with uaeangler.com) ───────────────

async function chatJson(path, options) {
  const res = await apiFetch(path, options);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error ?? t('chat.failed'));
    // Not connected yet: the caller offers Connect instead of an error.
    Object.assign(err, { status: res.status, code: body.code, connection: body.connection, connectionId: body.connection_id, userId: body.user_id });
    throw err;
  }
  return body;
}

/** The angler's conversations, newest first, each with unread state. */
export async function fetchConversations() {
  const body = await chatJson('/api/conversations/list');
  return (body.conversations ?? []).map(c => ({
    ...c,
    unread: !!c.last_message_at && (!c.my_last_read_at || c.last_message_at > c.my_last_read_at),
  }));
}

export const fetchMessages = async (id) => (await chatJson(`/api/conversations/${id}/messages`)).messages ?? [];
/** The 100 messages before a time: { messages, more }. */
export const fetchOlderMessages = (id, beforeIso) => chatJson(`/api/conversations/${id}/messages?before=${encodeURIComponent(beforeIso)}`);
/**
 * Sends text, or a card: { kind: 'photo'|'spot'|'location'|'plan'|'poll', body?, attachment }.
 * replyTo answers a message.
 */
export async function sendMessage(id, content, replyTo) {
  const payload = typeof content === 'string' ? { body: content } : content;
  return (await chatJson(`/api/conversations/${id}/messages`, { method: 'POST', body: JSON.stringify({ ...payload, ...(replyTo ? { reply_to: replyTo } : {}) }) })).message;
}
export const deleteMessage = (id, messageId) => chatJson(`/api/conversations/${id}/messages/${messageId}`, { method: 'DELETE' });
export const markConversationRead = (id) => apiFetch(`/api/conversations/${id}/read`, { method: 'POST' }).catch(() => {});
export const fetchConversationMembers = async (id) => (await chatJson(`/api/conversations/${id}/members`)).members ?? [];
export const leaveConversation = (id) => chatJson(`/api/conversations/${id}`, { method: 'DELETE' });
export const addGroupMembers = (id, usernames) => chatJson(`/api/conversations/${id}/members`, { method: 'POST', body: JSON.stringify({ member_usernames: usernames }) });

/** Opens (or starts) a direct chat; pass { userId } or { username }. Resolves to the conversation id. */
export async function openDirectChat({ userId, username }) {
  const body = await chatJson('/api/conversations/dm', { method: 'POST', body: JSON.stringify(userId ? { user_id: userId } : { username }) });
  return body.id;
}

/** Starts a group chat with members chosen by username. Resolves to the conversation id. */
export async function createGroupChat(name, usernames) {
  const body = await chatJson('/api/conversations/group', { method: 'POST', body: JSON.stringify({ name, member_usernames: usernames }) });
  return body.conversation?.id ?? body.id ?? body.conversation_id;
}

/** Members by name or username (at least 2 letters). */
export async function searchMembers(q) {
  if (!q || q.trim().length < 2) return [];
  const body = await chatJson(`/api/users/search?q=${encodeURIComponent(q.trim())}&limit=15`);
  return body.users ?? [];
}

// ── Connect before you chat ────────────────────────────────────
// Anglers chat once they have accepted each other's request.

/** { incoming: [{id, user, note, created_at}], outgoing: [...], connections: [{id, user, since}] } */
export const fetchConnections = () => chatJson('/api/connections');

/** Asks to connect. Resolves to 'pending', or 'accepted' if they had already asked you. */
export async function requestConnection({ userId, username, note }) {
  try {
    const body = await chatJson('/api/connections', { method: 'POST', body: JSON.stringify({ ...(userId ? { user_id: userId } : { username }), ...(note ? { note } : {}) }) });
    return body.status;
  } catch (err) {
    if (err.status === 403) throw new Error(t('conn.not_accepting'));
    if (err.status === 429) throw new Error(t('conn.limit'));
    throw err;
  }
}

/** accept | decline (asked), cancel (asked by me), remove (connected). */
export const answerConnection = (id, action) => chatJson(`/api/connections/${id}`, { method: 'POST', body: JSON.stringify({ action }) });

// ── Chat cards, reactions, groups ──────────────────────────────

/** Uploads a chat photo (shrunk, location data removed); returns the path for a photo message. */
export async function uploadChatPhoto(conversationId, uri) {
  const res = await postForm(`/api/conversations/${conversationId}/photo`, await photoForm(uri));
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? t('chat.failed'));
  return body.path;
}
export const reactToMessage = async (id, messageId, emoji) => (await chatJson(`/api/conversations/${id}/messages/${messageId}/react`, { method: 'POST', body: JSON.stringify({ emoji }) })).reactions;
/** Plans: going | maybe | no. Polls: option number. The same answer again takes it back. */
export const respondToMessage = async (id, messageId, choice) => (await chatJson(`/api/conversations/${id}/messages/${messageId}/respond`, { method: 'POST', body: JSON.stringify({ choice }) })).responses;
/** hours: 8, 168, -1 (until turned back on) or 0 (unmute). */
export const muteChat = (id, hours) => chatJson(`/api/conversations/${id}/mute`, { method: 'POST', body: JSON.stringify({ hours }) });
export const fetchChatSettings = (id) => chatJson(`/api/conversations/${id}/settings`);
export const updateChatSettings = (id, patch) => chatJson(`/api/conversations/${id}/settings`, { method: 'PATCH', body: JSON.stringify(patch) });
/** Joins a group by invite code/link ({ code }) or a public group ({ id }). Resolves to { id, name }. */
export async function joinGroup(args) {
  try { return await chatJson('/api/conversations/join', { method: 'POST', body: JSON.stringify(args) }); }
  catch (err) {
    if (err.status === 404 || err.status === 400) throw new Error(t('chat2.invite_invalid'));
    if (err.status === 409) throw new Error(t('chat2.group_full'));
    throw err;
  }
}
export const fetchPublicGroups = async (emirate) => (await chatJson(`/api/conversations/public${emirate ? `?emirate=${emirate}` : ''}`)).groups ?? [];
export const inviteLink = (code) => `${API_BASE}/community/messages?join=${code}`;

/** What the signed-in angler has left of each AI feature this period; null if unknown. */
export async function getAiAllowance() {
  try {
    const res = await apiFetch('/api/ai-allowance');
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
