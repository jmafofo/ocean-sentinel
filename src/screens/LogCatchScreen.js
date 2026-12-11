/**
 * LogCatchScreen
 *
 * Triggered after a successful fish identification.
 * Lets the user log full catch details — including a social-media video link
 * (YouTube, TikTok, Instagram, Facebook) — and syncs the record to their
 * UAE Angler profile.
 *
 * Route params:
 *   topResult  — the top identification result from IdentificationScreen
 *   location   — { latitude, longitude } from GPS at time of capture
 *   imageUri   — local photo URI
 */

import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  StyleSheet, Alert, ActivityIndicator, Switch, KeyboardAvoidingView, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { isLoggedIn, getUser } from '../services/auth';
import { submitCatch, uploadCatchPhoto } from '../services/api';
import { t, dirIcon } from '../i18n';

// ── Palette (matches HUD theme) ───────────────────────────────────────────────
const C = {
  bg:      '#050e1f',
  surface: '#0a1628',
  card:    '#0d1f3c',
  border:  '#12305a',
  accent:  '#00d4aa',
  blue:    '#4fc3f7',
  amber:   '#ffb74d',
  red:     '#ef5350',
  text:    '#ddeeff',
  sub:     '#6a9fc0',
  dim:     '#2a4a6a',
};

// ── Video URL validator (YouTube / TikTok / Instagram / Facebook) ─────────────
const VIDEO_PLATFORMS = [
  'youtube.com', 'youtu.be',
  'tiktok.com',
  'instagram.com',
  'facebook.com', 'fb.watch',
];

function isValidVideoUrl(url) {
  if (!url) return true; // optional field
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    return VIDEO_PLATFORMS.some(p => host === p || host.endsWith('.' + p));
  } catch {
    return false;
  }
}

/** Returns the best Ionicons name + colour for the detected platform. */
function detectPlatformIcon(url) {
  if (!url) return { icon: 'play-circle-outline', color: '#6a9fc0' };
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    if (host.includes('youtube') || host.includes('youtu.be'))
      return { icon: 'logo-youtube', color: '#ff0000' };
    if (host.includes('tiktok'))
      return { icon: 'logo-tiktok', color: '#69c9d0' };
    if (host.includes('instagram'))
      return { icon: 'logo-instagram', color: '#e1306c' };
    if (host.includes('facebook') || host.includes('fb.watch'))
      return { icon: 'logo-facebook', color: '#1877f2' };
  } catch { /* ignore */ }
  return { icon: 'play-circle-outline', color: '#6a9fc0' };
}

// ── Field component ───────────────────────────────────────────────────────────
function Field({ label, icon, children, required }) {
  return (
    <View style={styles.field}>
      <View style={styles.fieldLabel}>
        <Ionicons name={icon} size={13} color={C.sub} />
        <Text style={styles.fieldLabelText}>{label}{required && <Text style={{ color: C.accent }}> *</Text>}</Text>
      </View>
      {children}
    </View>
  );
}

// ── Main screen ───────────────────────────────────────────────────────────────
export default function LogCatchScreen({ route, navigation }) {
  const { topResult, location, imageUri } = route.params ?? {};

  const [loggedIn, setLoggedIn]   = useState(null); // null = checking
  const [user, setUser]           = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // Form fields
  const [weightKg, setWeightKg]       = useState('');
  const [lengthCm, setLengthCm]       = useState('');
  const [bait, setBait]               = useState('');
  const [technique, setTechnique]     = useState('');
  const [locationName, setLocationName] = useState('');
  const [videoUrl, setVideoUrl]       = useState('');
  const [notes, setNotes]             = useState('');
  const [isPublic, setIsPublic]       = useState(true);

  useEffect(() => {
    (async () => {
      const ok = await isLoggedIn();
      setLoggedIn(ok);
      if (ok) setUser(await getUser());
    })();
  }, []);

  const videoValid   = isValidVideoUrl(videoUrl);
  const platformIcon = detectPlatformIcon(videoUrl);

  const handleSubmit = async () => {
    if (!loggedIn) {
      Alert.alert(t('logCatch.sign_in_required_title'), t('logCatch.sign_in_required_msg'), [
        { text: t('common.cancel') },
        { text: t('logCatch.sign_in'), onPress: () => navigation.navigate('Home', { screen: 'Profile' }) },
      ]);
      return;
    }
    if (!videoValid) {
      Alert.alert(
        t('logCatch.invalid_video_title'),
        t('logCatch.invalid_video_msg'),
      );
      return;
    }

    setSubmitting(true);
    try {
      // The photo goes up first; if that fails the catch is still saved without it.
      let photoUrl;
      if (imageUri) {
        try { photoUrl = await uploadCatchPhoto(imageUri); } catch (e) { console.warn('[LogCatch] photo upload failed:', e?.message); }
      }
      await submitCatch({
        species:          topResult.species.name,
        scientific_name:  topResult.species.scientificName,
        weight_kg:        weightKg  ? parseFloat(weightKg)  : undefined,
        length_cm:        lengthCm  ? parseFloat(lengthCm)  : undefined,
        bait:             bait      || undefined,
        technique:        technique || undefined,
        location_name:    locationName || undefined,
        latitude:         location?.latitude,
        longitude:        location?.longitude,
        video_url:        videoUrl || undefined,
        notes:            notes || undefined,
        is_public:        isPublic,
        photo_url:        photoUrl,
        identify_id:      topResult.identifyId ?? undefined,
        identification_status: 'identified',
        source:           'ocean_sentinel',
      });
      setSubmitted(true);
    } catch (err) {
      if (err.message === 'SESSION_EXPIRED') {
        Alert.alert(t('logCatch.session_expired_title'), t('logCatch.session_expired_msg'));
      } else {
        Alert.alert(t('logCatch.sync_failed_title'), err.message ?? t('logCatch.sync_failed_msg'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  // ── Auth check loading ──────────────────────────────────────────────────────
  if (loggedIn === null) {
    return (
      <SafeAreaView style={styles.safe}>
        <ActivityIndicator color={C.accent} style={{ flex: 1 }} />
      </SafeAreaView>
    );
  }

  // ── Success screen ──────────────────────────────────────────────────────────
  if (submitted) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.successView}>
          <View style={styles.successOrb}>
            <Ionicons name="checkmark" size={42} color={C.accent} />
          </View>
          <Text style={styles.successTitle}>{t('logCatch.success_title')}</Text>
          <Text style={styles.successSub}>
            {t('logCatch.success_live_at')}
          </Text>
          <Text style={styles.successUrl}>
            uaeangler.com/creators/{user?.user_metadata?.username ?? '…'}
          </Text>
          {videoUrl ? (
            <View style={[styles.successYt, { backgroundColor: platformIcon.color + '18', borderColor: platformIcon.color + '44' }]}>
              <Ionicons name={platformIcon.icon} size={14} color={platformIcon.color} />
              <Text style={[styles.successYtText, { color: platformIcon.color }]}>{t('logCatch.video_attached')}</Text>
            </View>
          ) : null}
          <TouchableOpacity style={styles.successBtn} onPress={() => navigation.popToTop()}>
            <Text style={styles.successBtnText}>{t('logCatch.back_home')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.successBtnSecondary} onPress={() => navigation.goBack()}>
            <Text style={styles.successBtnSecondaryText}>{t('logCatch.log_another')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

          {/* ── Header ─────────────────────────────────────────────── */}
          <View style={styles.header}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
              <Ionicons name={dirIcon('arrow-back')} size={20} color={C.text} />
            </TouchableOpacity>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.eyebrow}>// {t('logCatch.eyebrow')}</Text>
              <Text style={styles.title}>{t('logCatch.sync_title')}</Text>
            </View>
          </View>

          {/* ── Identified species card ─────────────────────────── */}
          <View style={styles.speciesCard}>
            <View style={styles.speciesCardLeft}>
              <Text style={styles.speciesCardLabel}>{t('logCatch.identified_species')}</Text>
              <Text style={styles.speciesName}>{topResult?.species?.name ?? '—'}</Text>
              <Text style={styles.speciesSci}>{topResult?.species?.scientificName ?? ''}</Text>
            </View>
            <View style={[styles.confBadge, {
              borderColor: (topResult?.confidence ?? 0) >= 0.8 ? C.accent
                : (topResult?.confidence ?? 0) >= 0.55 ? C.amber : C.red,
            }]}>
              <Text style={[styles.confVal, {
                color: (topResult?.confidence ?? 0) >= 0.8 ? C.accent
                  : (topResult?.confidence ?? 0) >= 0.55 ? C.amber : C.red,
              }]}>
                {Math.round((topResult?.confidence ?? 0) * 100)}
              </Text>
              <Text style={styles.confPct}>%</Text>
            </View>
          </View>

          {/* ── GPS info ────────────────────────────────────────── */}
          {location && (
            <View style={styles.gpsRow}>
              <Ionicons name="location" size={13} color={C.accent} />
              <Text style={styles.gpsText}>
                GPS: {Math.abs(location.latitude).toFixed(5)}°{location.latitude >= 0 ? 'N' : 'S'}{'  '}{Math.abs(location.longitude).toFixed(5)}°{location.longitude >= 0 ? 'E' : 'W'}
              </Text>
            </View>
          )}
          {location && <Text style={styles.gpsNote}>{t('logCatch.location_note')}</Text>}

          {/* ── Not logged in banner ────────────────────────────── */}
          {!loggedIn && (
            <TouchableOpacity
              style={styles.authBanner}
              onPress={() => navigation.navigate('Home', { screen: 'Profile' })}
            >
              <Ionicons name="person-circle-outline" size={18} color={C.amber} />
              <Text style={styles.authBannerText}>{t('logCatch.auth_banner')}</Text>
              <Ionicons name={dirIcon('chevron-forward')} size={14} color={C.amber} />
            </TouchableOpacity>
          )}

          {/* ── Video Link (YouTube / TikTok / Instagram / Facebook) ── */}
          <View style={[styles.ytCard, !videoValid && videoUrl.length > 0 && { borderColor: C.red + '88' }]}>
            <View style={styles.ytHeader}>
              <Ionicons name={platformIcon.icon} size={20} color={platformIcon.color} />
              <Text style={styles.ytTitle}>{t('logCatch.video_link')}</Text>
              <Text style={styles.ytOptional}>{t('logCatch.optional')}</Text>
            </View>
            <TextInput
              style={[styles.ytInput, !videoValid && videoUrl.length > 0 && { color: C.red }]}
              value={videoUrl}
              onChangeText={setVideoUrl}
              placeholder="YouTube · TikTok · Instagram · Facebook"
              placeholderTextColor={C.dim}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            {!videoValid && videoUrl.length > 0 && (
              <Text style={styles.ytError}>{t('logCatch.video_accepted')}</Text>
            )}
            <Text style={styles.ytHint}>
              {t('logCatch.video_hint')}
            </Text>
          </View>

          {/* ── Measurements ───────────────────────────────────── */}
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>// {t('logCatch.section_measurements')}</Text>
            <View style={styles.row}>
              <Field label={t('logCatch.weight_kg')} icon="scale-outline" style={{ flex: 1 }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={weightKg}
                  onChangeText={setWeightKg}
                  placeholder={t('logCatch.weight_placeholder')}
                  placeholderTextColor={C.dim}
                  keyboardType="decimal-pad"
                />
              </Field>
              <View style={{ width: 10 }} />
              <Field label={t('logCatch.length_cm')} icon="resize-outline" style={{ flex: 1 }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={lengthCm}
                  onChangeText={setLengthCm}
                  placeholder={t('logCatch.length_placeholder')}
                  placeholderTextColor={C.dim}
                  keyboardType="decimal-pad"
                />
              </Field>
            </View>
          </View>

          {/* ── Spot info ───────────────────────────────────────── */}
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>// {t('logCatch.section_location')}</Text>
            <Field label={t('logCatch.spot_name')} icon="location-outline">
              <TextInput
                style={styles.input}
                value={locationName}
                onChangeText={setLocationName}
                placeholder={t('logCatch.spot_placeholder')}
                placeholderTextColor={C.dim}
              />
            </Field>
          </View>

          {/* ── Technique ───────────────────────────────────────── */}
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>// {t('logCatch.section_technique')}</Text>
            <View style={styles.row}>
              <Field label={t('logCatch.bait')} icon="fish-outline">
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={bait}
                  onChangeText={setBait}
                  placeholder={t('logCatch.bait_placeholder')}
                  placeholderTextColor={C.dim}
                />
              </Field>
              <View style={{ width: 10 }} />
              <Field label={t('logCatch.method')} icon="settings-outline">
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={technique}
                  onChangeText={setTechnique}
                  placeholder={t('logCatch.method_placeholder')}
                  placeholderTextColor={C.dim}
                />
              </Field>
            </View>
          </View>

          {/* ── Notes ───────────────────────────────────────────── */}
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>// {t('logCatch.section_notes')}</Text>
            <TextInput
              style={[styles.input, styles.notesInput]}
              value={notes}
              onChangeText={setNotes}
              placeholder={t('logCatch.notes_placeholder')}
              placeholderTextColor={C.dim}
              multiline
              numberOfLines={3}
            />
          </View>

          {/* ── Public toggle ───────────────────────────────────── */}
          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.toggleLabel}>{t('logCatch.public_label')}</Text>
              <Text style={styles.toggleSub}>{t('logCatch.public_sub')}</Text>
            </View>
            <Switch
              value={isPublic}
              onValueChange={setIsPublic}
              trackColor={{ false: C.border, true: C.accent + '88' }}
              thumbColor={isPublic ? C.accent : C.sub}
            />
          </View>

          {/* ── Submit ──────────────────────────────────────────── */}
          <TouchableOpacity
            style={[styles.submitBtn, (!loggedIn || submitting) && styles.submitBtnDisabled]}
            onPress={handleSubmit}
            disabled={submitting}
            activeOpacity={0.85}
          >
            {submitting ? (
              <ActivityIndicator color={C.bg} size="small" />
            ) : (
              <>
                <Ionicons name="cloud-upload-outline" size={18} color={loggedIn ? C.bg : C.sub} />
                <Text style={[styles.submitBtnText, !loggedIn && { color: C.sub }]}>
                  {loggedIn ? t('logCatch.sync_title') : t('logCatch.sign_in_to_sync')}
                </Text>
              </>
            )}
          </TouchableOpacity>

          <View style={{ height: 40 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safe:    { flex: 1, backgroundColor: C.bg },
  scroll:  { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
  },
  backBtn: {
    width: 38, height: 38,
    borderRadius: 10,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { color: C.sub, fontSize: 9, fontWeight: '700', letterSpacing: 2 },
  title:   { color: C.text, fontSize: 18, fontWeight: '900', letterSpacing: 1 },

  speciesCard: {
    backgroundColor: C.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.accent + '44',
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  speciesCardLeft: { flex: 1, paddingRight: 12 },
  speciesCardLabel: { color: C.sub, fontSize: 9, fontWeight: '700', letterSpacing: 2, marginBottom: 4 },
  speciesName: { color: C.text, fontSize: 18, fontWeight: '800' },
  speciesSci:  { color: C.sub, fontSize: 12, fontStyle: 'italic', marginTop: 2 },
  confBadge: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  confVal: { fontSize: 22, fontWeight: '900', lineHeight: 24 },
  confPct: { color: C.sub, fontSize: 10, fontWeight: '700', lineHeight: 18, marginBottom: 2 },

  gpsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  gpsNote: { color: C.sub, fontSize: 11, lineHeight: 16, marginTop: -10, marginBottom: 16, paddingHorizontal: 4, textAlign: 'auto' },
  gpsText: { color: C.sub, fontSize: 11, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' },

  authBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#1a1200',
    borderWidth: 1,
    borderColor: C.amber + '55',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  authBannerText: { flex: 1, color: C.amber, fontSize: 13, fontWeight: '600' },

  ytCard: {
    backgroundColor: C.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#cc000044',
    padding: 16,
    marginBottom: 8,
  },
  ytHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  ytTitle: { color: C.text, fontSize: 14, fontWeight: '700', flex: 1 },
  ytOptional: { color: C.dim, fontSize: 10, fontWeight: '600', letterSpacing: 1 },
  ytInput: {
    backgroundColor: C.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.border,
    color: C.text,
    fontSize: 13,
    padding: 10,
    marginBottom: 6,
  },
  ytError: { color: C.red, fontSize: 11, marginBottom: 4 },
  ytHint: { color: C.sub, fontSize: 11, lineHeight: 16 },

  section: { marginBottom: 8 },
  sectionLabel: {
    color: C.accent,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 2,
    marginBottom: 10,
    marginTop: 16,
  },
  row: { flexDirection: 'row' },

  field:         { flex: 1 },
  fieldLabel:    { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 6 },
  fieldLabelText: { color: C.sub, fontSize: 10, fontWeight: '700', letterSpacing: 1.2 },

  input: {
    backgroundColor: C.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    color: C.text,
    fontSize: 14,
    padding: 12,
  },
  notesInput: {
    minHeight: 80,
    textAlignVertical: 'top',
  },

  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    padding: 14,
    marginTop: 16,
    marginBottom: 20,
  },
  toggleLabel: { color: C.text, fontSize: 14, fontWeight: '600' },
  toggleSub:   { color: C.sub, fontSize: 11, marginTop: 2 },

  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.accent,
    borderRadius: 14,
    paddingVertical: 16,
    gap: 10,
    shadowColor: C.accent,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  submitBtnDisabled: { backgroundColor: C.card, shadowOpacity: 0 },
  submitBtnText: { color: C.bg, fontSize: 14, fontWeight: '900', letterSpacing: 1.5 },

  // Success screen
  successView: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
  successOrb: {
    width: 90, height: 90,
    borderRadius: 45,
    backgroundColor: C.card,
    borderWidth: 2,
    borderColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    shadowColor: C.accent,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 20,
    elevation: 10,
  },
  successTitle: { color: C.text, fontSize: 20, fontWeight: '900', letterSpacing: 2, marginBottom: 6 },
  successSub:   { color: C.sub, fontSize: 13, textAlign: 'center' },
  successUrl:   { color: C.accent, fontSize: 13, fontWeight: '700', marginTop: 4, textAlign: 'center' },
  successYt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1a0000',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginTop: 12,
  },
  successYtText: { color: C.red, fontSize: 12, fontWeight: '600' },
  successBtn: {
    backgroundColor: C.accent,
    borderRadius: 12,
    paddingHorizontal: 32,
    paddingVertical: 14,
    marginTop: 28,
    width: '100%',
    alignItems: 'center',
    shadowColor: C.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  successBtnText: { color: C.bg, fontSize: 14, fontWeight: '900', letterSpacing: 1.5 },
  successBtnSecondary: {
    borderRadius: 12,
    paddingHorizontal: 32,
    paddingVertical: 12,
    marginTop: 10,
    width: '100%',
    alignItems: 'center',
  },
  successBtnSecondaryText: { color: C.sub, fontSize: 14, fontWeight: '600' },
});
