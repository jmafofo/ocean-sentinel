/**
 * Add a fishing spot an angler has found. Uses where the phone is (the pin
 * can be moved), with how to get there, where to park or launch, and a photo.
 * Every spot is checked against satellite imagery before it appears in the
 * guide on uaeangler.com and in the app.
 */
import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Alert,
  ActivityIndicator, Image, KeyboardAvoidingView, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import MapView, { Marker } from 'react-native-maps';
import { MAPS_READY } from '../services/maps';
import { isLoggedIn } from '../services/auth';
import { suggestSpot, fetchMySpotSuggestions, uploadCatchPhoto } from '../services/api';
import { getCachedSpots, nearestSpot, kmBetween } from '../services/spots';
import { emirates } from '../data/topSpots';
import { t, dirIcon } from '../i18n';

const C = {
  bg: '#050e1f', surface: '#0a1628', card: '#0d1f3c', border: '#12305a', accent: '#00d4aa',
  blue: '#4fc3f7', amber: '#ffb74d', text: '#ddeeff', sub: '#6a9fc0', dim: '#2a4a6a',
};

// Stored in English (the website translates them); shown in the app's language.
const TYPES = [
  { value: 'Shore', key: 'guide.type_shore' },
  { value: 'Shore/Breakwater', key: 'guide.type_rocks' },
  { value: 'Shore/Beach', key: 'guide.type_beach' },
  { value: 'Shore/Pier', key: 'guide.type_pier' },
  { value: 'Mangrove/Flats', key: 'guide.type_mangrove' },
  { value: 'Kayak', key: 'guide.type_kayak' },
  { value: 'Boat', key: 'guide.type_boat' },
  { value: 'Deep Sea/Offshore', key: 'guide.type_offshore' },
];
const EMIRATES = emirates.filter(e => e !== 'All');

const inUae = p => p && p.latitude >= 22 && p.latitude <= 27 && p.longitude >= 51 && p.longitude <= 57;
const round6 = n => Math.round(n * 1e6) / 1e6;

export default function AddSpotScreen({ navigation }) {
  const [signedIn, setSignedIn] = useState(null);
  const [pin, setPin] = useState(null);           // { latitude, longitude }
  const [accuracy, setAccuracy] = useState(null);
  const [locating, setLocating] = useState(false);
  const [known, setKnown] = useState([]);
  const [name, setName] = useState('');
  const [emirate, setEmirate] = useState('');
  const [type, setType] = useState('Shore');
  const [species, setSpecies] = useState('');
  const [description, setDescription] = useState('');
  const [access, setAccess] = useState('');
  const [bestTime, setBestTime] = useState('');
  const [parking, setParking] = useState(null);
  const [photo, setPhoto] = useState(null);       // local uri
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [mine, setMine] = useState([]);

  const locate = useCallback(async (forParking = false) => {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') { Alert.alert(t('guide.location_needed'), t('nav.permission_denied_gps')); return; }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
      const p = { latitude: round6(loc.coords.latitude), longitude: round6(loc.coords.longitude) };
      if (!inUae(p)) { Alert.alert(t('guide.outside_uae_title'), t('guide.outside_uae')); return; }
      if (forParking) setParking(p);
      else { setPin(p); setAccuracy(loc.coords.accuracy ?? null); }
    } catch {
      Alert.alert(t('guide.location_needed'), t('guide.gps_failed'));
    } finally {
      setLocating(false);
    }
  }, []);

  useEffect(() => {
    isLoggedIn().then(ok => {
      setSignedIn(ok);
      if (ok) fetchMySpotSuggestions().then(setMine).catch(() => {});
    }).catch(() => setSignedIn(false));
    getCachedSpots().then(setKnown);
    locate(false);
  }, [locate]);

  // The emirate of the nearest known spot, until the angler picks one.
  useEffect(() => {
    if (!pin || emirate || !known.length) return;
    const near = nearestSpot(pin, known, 60);
    if (near && EMIRATES.includes(near.spot.emirate)) setEmirate(near.spot.emirate);
  }, [pin, known, emirate]);

  const close = pin ? nearestSpot(pin, known, 0.3) : null;

  const pickPhoto = async fromCamera => {
    const perm = fromCamera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== 'granted') {
      Alert.alert(t('camera.permission_required'), fromCamera ? t('spotPhotos.camera_permission') : t('camera.gallery_permission'));
      return;
    }
    const opts = { mediaTypes: ['images'], quality: 0.85 };
    const r = fromCamera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (!r.canceled && r.assets?.[0]?.uri) setPhoto(r.assets[0].uri);
  };

  const send = async (confirmNew = false) => {
    if (!name.trim()) { Alert.alert(t('guide.name_needed')); return; }
    if (!pin) { Alert.alert(t('guide.location_needed'), t('guide.pin_needed')); return; }
    setSending(true);
    try {
      // Re-encoded on the server without location or camera details.
      const photoUrl = photo ? await uploadCatchPhoto(photo) : null;
      const r = await suggestSpot({
        name: name.trim(),
        emirate: emirate || null,
        latitude: pin.latitude,
        longitude: pin.longitude,
        access_type: type,
        description: description.trim() || null,
        access_notes: access.trim() || null,
        best_time: bestTime.trim() || null,
        target_species: species.split(/[,،、，]/).map(s => s.trim()).filter(Boolean),
        photo_url: photoUrl,
        ...(parking ? { parking_latitude: parking.latitude, parking_longitude: parking.longitude } : {}),
      }, { confirmNew });
      if (r.near) {
        const spot = known.find(s => s.id === r.near.slug);
        Alert.alert(t('guide.same_place_title'), t('guide.near_known', { name: r.near.name, m: r.near.metres }), [
          { text: t('common.cancel'), style: 'cancel' },
          ...(spot ? [{ text: t('guide.open_that_spot'), onPress: () => navigation.replace('SpotDetail', { spot }) }] : []),
          { text: t('guide.different_spot'), onPress: () => send(true) },
        ]);
        return;
      }
      setSent(true);
      fetchMySpotSuggestions().then(setMine).catch(() => {});
    } catch (e) {
      Alert.alert(t('guide.send_failed'), e.message);
    } finally {
      setSending(false);
    }
  };

  const header = (
    <View style={s.header}>
      <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn} accessibilityRole="button" accessibilityLabel={t('common.go_back')}>
        <Ionicons name={dirIcon('arrow-back')} size={20} color={C.text} />
      </TouchableOpacity>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={s.eyebrow}>// {t('guide.add_eyebrow')}</Text>
        <Text style={s.title}>{t('guide.add_spot_title')}</Text>
      </View>
    </View>
  );

  if (signedIn === false) {
    return (
      <SafeAreaView style={s.safe} edges={['top']}>
        {header}
        <View style={s.center}>
          <Ionicons name="person-circle-outline" size={48} color={C.sub} />
          <Text style={s.centerTitle}>{t('guide.sign_in_title')}</Text>
          <Text style={s.centerText}>{t('guide.sign_in_text')}</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (sent) {
    return (
      <SafeAreaView style={s.safe} edges={['top']}>
        {header}
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          <View style={[s.card, { alignItems: 'center' }]}>
            <Ionicons name="checkmark-circle" size={44} color={C.accent} />
            <Text style={s.centerTitle}>{t('guide.sent_title')}</Text>
            <Text style={s.centerText}>{t('guide.sent_text')}</Text>
            <TouchableOpacity style={[s.sendBtn, { alignSelf: 'stretch' }]} onPress={() => navigation.goBack()}>
              <Text style={s.sendText}>{t('guide.back_to_spots')}</Text>
            </TouchableOpacity>
          </View>
          <Mine list={mine} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      {header}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <Text style={s.intro}>{t('guide.add_intro')}</Text>

          {/* Where */}
          <View style={s.card}>
            <Text style={s.label}>◆ {t('guide.where')}</Text>
            {pin && MAPS_READY ? (
              <View style={s.mapWrap}>
                <MapView
                  style={{ flex: 1 }}
                  initialRegion={{ ...pin, latitudeDelta: 0.006, longitudeDelta: 0.006 }}
                  mapType="hybrid"
                  showsUserLocation
                  onPress={e => setPin(e.nativeEvent.coordinate)}
                >
                  <Marker coordinate={pin} draggable pinColor={C.accent} onDragEnd={e => setPin(e.nativeEvent.coordinate)} />
                  {parking && <Marker coordinate={parking} pinColor={C.blue} title={t('guide.parking_point')} />}
                </MapView>
              </View>
            ) : null}
            <Text style={s.coords}>
              {pin ? `${pin.latitude.toFixed(5)}, ${pin.longitude.toFixed(5)}` : locating ? t('nav.acquiring') : '—'}
              {accuracy != null && pin ? `  ·  ±${Math.round(accuracy)} m` : ''}
            </Text>
            {MAPS_READY && pin && <Text style={s.help}>{t('guide.pin_help')}</Text>}
            <TouchableOpacity style={s.smallBtn} onPress={() => locate(false)} disabled={locating}>
              {locating ? <ActivityIndicator size="small" color={C.accent} /> : <Ionicons name="locate" size={15} color={C.accent} />}
              <Text style={s.smallBtnText}>{t('guide.use_here')}</Text>
            </TouchableOpacity>
            {accuracy != null && accuracy > 50 && <Text style={[s.help, { color: C.amber }]}>{t('guide.weak_gps')}</Text>}
            {close && (
              <View style={s.warn}>
                <Ionicons name="information-circle-outline" size={16} color={C.amber} />
                <Text style={s.warnText}>{t('guide.near_known', { name: close.spot.name, m: Math.round(close.km * 1000) })}</Text>
              </View>
            )}
          </View>

          {/* What */}
          <View style={s.card}>
            <Text style={s.label}>◆ {t('guide.spot_name')} *</Text>
            <TextInput style={s.input} value={name} onChangeText={setName} maxLength={80} placeholder={t('guide.spot_name_placeholder')} placeholderTextColor={C.dim} />

            <Text style={[s.label, s.gap]}>◆ {t('guide.emirate')}</Text>
            <View style={s.chips}>
              {EMIRATES.map(e => (
                <TouchableOpacity key={e} style={[s.chip, emirate === e && s.chipOn]} onPress={() => setEmirate(e)}>
                  <Text style={[s.chipText, emirate === e && s.chipTextOn]}>{e}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[s.label, s.gap]}>◆ {t('guide.fished_from')}</Text>
            <View style={s.chips}>
              {TYPES.map(x => (
                <TouchableOpacity key={x.value} style={[s.chip, type === x.value && s.chipOn]} onPress={() => setType(x.value)}>
                  <Text style={[s.chipText, type === x.value && s.chipTextOn]}>{t(x.key)}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[s.label, s.gap]}>◆ {t('guide.species_caught')}</Text>
            <TextInput style={s.input} value={species} onChangeText={setSpecies} placeholder={t('guide.species_placeholder')} placeholderTextColor={C.dim} />

            <Text style={[s.label, s.gap]}>◆ {t('guide.about_spot')}</Text>
            <TextInput style={[s.input, s.multi]} value={description} onChangeText={setDescription} maxLength={1000} multiline placeholder={t('guide.about_placeholder')} placeholderTextColor={C.dim} />
          </View>

          {/* How to get there */}
          <View style={s.card}>
            <Text style={s.label}>◆ {t('guide.how_to_get_there')}</Text>
            <TextInput style={[s.input, s.multi]} value={access} onChangeText={setAccess} maxLength={500} multiline placeholder={t('guide.access_placeholder')} placeholderTextColor={C.dim} />

            <Text style={[s.label, s.gap]}>◆ {t('guide.parking_label')}</Text>
            <Text style={s.help}>{t('guide.parking_help')}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <TouchableOpacity style={s.smallBtn} onPress={() => locate(true)} disabled={locating}>
                <Ionicons name="car-outline" size={15} color={C.accent} />
                <Text style={s.smallBtnText}>{parking ? t('guide.parking_marked', { lat: parking.latitude.toFixed(5), lon: parking.longitude.toFixed(5) }) : t('guide.parking_mark')}</Text>
              </TouchableOpacity>
              {parking && <TouchableOpacity onPress={() => setParking(null)}><Text style={s.link}>{t('guide.parking_clear')}</Text></TouchableOpacity>}
            </View>
            {parking && pin && <Text style={s.help}>{t('guide.parking_distance', { m: Math.round(kmBetween(parking, pin) * 1000) })}</Text>}

            <Text style={[s.label, s.gap]}>◆ {t('guide.best_time')}</Text>
            <TextInput style={s.input} value={bestTime} onChangeText={setBestTime} maxLength={200} placeholder={t('guide.best_time_placeholder')} placeholderTextColor={C.dim} />
          </View>

          {/* Photo */}
          <View style={s.card}>
            <Text style={s.label}>◆ {t('guide.photo_label')}</Text>
            {photo && <Image source={{ uri: photo }} style={s.photo} />}
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
              <TouchableOpacity style={s.smallBtn} onPress={() => pickPhoto(true)}>
                <Ionicons name="camera-outline" size={15} color={C.accent} />
                <Text style={s.smallBtnText}>{t('spotPhotos.take_photo')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.smallBtn} onPress={() => pickPhoto(false)}>
                <Ionicons name="images-outline" size={15} color={C.accent} />
                <Text style={s.smallBtnText}>{t('spotPhotos.from_library')}</Text>
              </TouchableOpacity>
            </View>
            <Text style={s.help}>{t('guide.photo_privacy')}</Text>
          </View>

          <TouchableOpacity style={[s.sendBtn, { marginHorizontal: 16 }, sending && { opacity: 0.6 }]} onPress={() => send(false)} disabled={sending || signedIn == null}>
            {sending ? <ActivityIndicator color={C.bg} /> : <Text style={s.sendText}>{t('guide.send_spot')}</Text>}
          </TouchableOpacity>
          <Text style={[s.help, { marginHorizontal: 24, textAlign: 'center' }]}>{t('guide.review_note')}</Text>

          <View style={{ paddingHorizontal: 16 }}><Mine list={mine} /></View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** The angler's own suggestions and where each one stands. */
function Mine({ list }) {
  if (!list?.length) return null;
  const color = { approved: C.accent, rejected: '#ef5350', pending: C.amber };
  return (
    <View style={[s.card, { marginHorizontal: 0 }]}>
      <Text style={s.label}>◆ {t('guide.my_spots')}</Text>
      {list.slice(0, 20).map(c => (
        <View key={c.id} style={s.mineRow}>
          <Text style={s.mineName} numberOfLines={1}>{c.name}</Text>
          <Text style={[s.mineStatus, { color: color[c.status] ?? C.sub }]}>{t(`guide.status_${c.status}`)}</Text>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  backBtn: { width: 38, height: 38, borderRadius: 10, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { color: C.sub, fontSize: 9, fontWeight: '700', letterSpacing: 2 },
  title: { color: C.text, fontSize: 18, fontWeight: '900', letterSpacing: 1 },
  intro: { color: C.sub, fontSize: 13, lineHeight: 19, marginHorizontal: 16, marginBottom: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  centerTitle: { color: C.text, fontSize: 18, fontWeight: '800', marginTop: 12, textAlign: 'center' },
  centerText: { color: C.sub, fontSize: 13, lineHeight: 19, marginTop: 8, textAlign: 'center' },
  card: { backgroundColor: C.card, borderRadius: 14, marginHorizontal: 16, marginTop: 12, padding: 14, borderWidth: 1, borderColor: C.border },
  label: { color: C.accent, fontSize: 10, fontWeight: '800', letterSpacing: 1.5, marginBottom: 8 },
  gap: { marginTop: 14 },
  mapWrap: { height: 220, borderRadius: 12, overflow: 'hidden', marginBottom: 8 },
  coords: { color: C.text, fontSize: 13, fontWeight: '600' },
  help: { color: C.sub, fontSize: 12, lineHeight: 17, marginTop: 6, marginBottom: 6 },
  smallBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderWidth: 1, borderColor: C.accent + '66', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, marginTop: 6 },
  smallBtnText: { color: C.accent, fontSize: 13, fontWeight: '700' },
  link: { color: C.sub, fontSize: 13, textDecorationLine: 'underline', marginTop: 6 },
  warn: { flexDirection: 'row', gap: 8, marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: C.amber + '14', borderWidth: 1, borderColor: C.amber + '55' },
  warnText: { flex: 1, color: '#ffd9a0', fontSize: 12, lineHeight: 17 },
  input: { backgroundColor: C.surface, borderRadius: 10, borderWidth: 1, borderColor: C.border, color: C.text, fontSize: 14, paddingHorizontal: 12, paddingVertical: 10 },
  multi: { minHeight: 70, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { borderColor: C.accent + '88', backgroundColor: C.accent + '22' },
  chipText: { color: C.sub, fontSize: 12, fontWeight: '600' },
  chipTextOn: { color: C.accent, fontWeight: '800' },
  photo: { height: 160, borderRadius: 10, marginBottom: 8 },
  sendBtn: { backgroundColor: C.accent, borderRadius: 14, paddingVertical: 15, alignItems: 'center', marginTop: 18 },
  sendText: { color: C.bg, fontSize: 15, fontWeight: '900', letterSpacing: 1 },
  mineRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.border },
  mineName: { color: C.text, fontSize: 14, flex: 1, marginRight: 10 },
  mineStatus: { fontSize: 12, fontWeight: '800' },
});
