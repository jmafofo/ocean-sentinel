/**
 * Guide to a spot: turn-by-turn driving in the phone's maps app for the road,
 * then a live compass for the last stretch on foot or by boat, which points
 * where to go from the way the phone is facing and says when you have arrived.
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, ScrollView, Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useKeepAwake } from 'expo-keep-awake';
import { MAPS_READY, directionsTo, wazeTo } from '../services/maps';
import { kmBetween } from '../services/spots';
import MapFallback from '../components/MapFallback';
import MapView, { Marker, Polyline } from 'react-native-maps';
import * as Location from 'expo-location';
import { t, dirIcon } from '../i18n';

const C = {
  bg: '#050e1f',
  surface: '#0a1628',
  card: '#0d1f3c',
  border: '#12305a',
  accent: '#00d4aa',
  blue: '#4fc3f7',
  amber: '#ffb74d',
  red: '#ef5350',
  text: '#ddeeff',
  sub: '#6a9fc0',
  dim: '#2a4a6a',
};

/** Past this distance the road is quicker than any compass: hand over to the maps app. */
const DRIVE_KM = 3;
/** Within this many metres (or the GPS accuracy, if worse) you are there. */
const ARRIVED_M = 40;
const BOAT_KNOTS = 18;
const WALK_KMH = 4.5;

function bearingTo(a, b) {
  const rad = Math.PI / 180;
  const dLon = (b.longitude - a.longitude) * rad;
  const y = Math.sin(dLon) * Math.cos(b.latitude * rad);
  const x = Math.cos(a.latitude * rad) * Math.sin(b.latitude * rad) - Math.sin(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.cos(dLon);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const cardinal = deg => CARDINALS[Math.round(deg / 45) % 8];

/** Distance for reading: metres up close, km further, and nautical miles on the water. */
function fmtDistance(km, byBoat) {
  if (km < 1) return `${Math.round(km * 1000 / 10) * 10} m`;
  if (byBoat) return `${(km / 1.852).toFixed(km < 18 ? 1 : 0)} NM`;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

function fmtMinutes(mins) {
  if (mins < 1) return t('nav.eta_min', { m: 1 });
  if (mins < 60) return t('nav.eta_min', { m: Math.round(mins) });
  const h = Math.floor(mins / 60), m = Math.round(mins % 60);
  return m > 0 ? t('nav.eta_hm', { h, m }) : t('nav.eta_h', { h });
}

/** Signed difference in degrees, -180..180: positive means turn right. */
const turnBy = (bearing, heading) => ((bearing - heading + 540) % 360) - 180;

export default function SpotNavigationScreen({ route, navigation }) {
  useKeepAwake();
  const { spot } = route.params ?? {};
  const [pos, setPos] = useState(null);        // { latitude, longitude, accuracy, speed }
  const [heading, setHeading] = useState(null); // degrees from true north, or null with no compass
  const [errorMsg, setErrorMsg] = useState(null);
  const [loading, setLoading] = useState(true);
  const subs = useRef([]);

  const target = { latitude: spot?.latitude ?? 0, longitude: spot?.longitude ?? 0 };
  const parking = spot?.parking ?? null;
  const byBoat = !!spot?.byBoat || parking?.kind === 'launch';

  const stop = () => { subs.current.forEach(s => s?.remove?.()); subs.current = []; };

  const start = useCallback(async () => {
    stop();
    setErrorMsg(null);
    setLoading(true);
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      setErrorMsg(t('nav.permission_denied_gps'));
      setLoading(false);
      return;
    }
    try {
      const first = await Location.getLastKnownPositionAsync();
      if (first) { setPos(first.coords); setLoading(false); }
      subs.current.push(await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 2000, distanceInterval: 3 },
        loc => { setPos(loc.coords); setLoading(false); },
      ));
    } catch (e) {
      setErrorMsg(t('guide.gps_failed'));
      setLoading(false);
      return;
    }
    try {
      subs.current.push(await Location.watchHeadingAsync(h => {
        const deg = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
        setHeading(Number.isFinite(deg) && deg >= 0 ? deg : null);
      }));
    } catch { setHeading(null); /* no compass: the arrow points from north instead */ }
  }, []);

  useEffect(() => { start(); return stop; }, [start]);

  if (!spot) return null;

  const km = pos ? kmBetween(pos, target) : null;
  const metres = km != null ? km * 1000 : null;
  const accuracy = pos?.accuracy ?? null;
  const arrived = metres != null && metres <= Math.max(ARRIVED_M, Math.min(accuracy ?? 0, 100));
  const farAway = km != null && km > DRIVE_KM;
  // On the road the first stop is where the car is left (or the boat launched), when anglers marked it.
  const driveTarget = parking ?? target;
  const bearing = pos ? bearingTo(pos, target) : null;
  const diff = bearing != null && heading != null ? turnBy(bearing, heading) : null;
  const arrowDeg = bearing == null ? 0 : heading != null ? diff : bearing;

  let instruction = '';
  if (diff != null) {
    const d = Math.round(Math.abs(diff));
    instruction = d <= 15 ? t('guide.straight_ahead') : d >= 160 ? t('guide.turn_around') : diff > 0 ? t('guide.turn_right', { d }) : t('guide.turn_left', { d });
  } else if (bearing != null) {
    instruction = t('guide.head_direction', { dir: `${Math.round(bearing)}° ${cardinal(bearing)}` });
  }

  const etaMins = km == null ? null : byBoat ? (km / 1.852) / BOAT_KNOTS * 60 : km / WALK_KMH * 60;
  const speedKmh = pos?.speed > 0.5 ? pos.speed * 3.6 : null;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} accessibilityRole="button" accessibilityLabel={t('common.go_back')}>
          <Ionicons name={dirIcon('arrow-back')} size={20} color={C.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.eyebrow}>// {t('nav.navigate')}</Text>
          <Text style={styles.title} numberOfLines={1}>{spot.name?.toUpperCase() ?? t('nav.spot')}</Text>
        </View>
        {accuracy != null && (
          <View style={[styles.gpsPill, accuracy > 50 && styles.gpsPillWeak]}>
            <Ionicons name="radio-outline" size={12} color={accuracy > 50 ? C.amber : C.accent} />
            <Text style={[styles.gpsText, accuracy > 50 && { color: C.amber }]}>±{Math.round(accuracy)} m</Text>
          </View>
        )}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={C.accent} size="large" />
          <Text style={styles.loadingText}>{t('nav.acquiring')}</Text>
        </View>
      ) : errorMsg ? (
        <View style={styles.center}>
          <Ionicons name="location-outline" size={48} color={C.red} />
          <Text style={styles.errorText}>{errorMsg}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={start}>
            <Text style={styles.retryBtnText}>{t('nav.retry')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.linkBtn} onPress={() => Linking.openSettings()}>
            <Text style={styles.linkText}>{t('guide.open_settings')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.linkBtn} onPress={() => directionsTo(driveTarget.latitude, driveTarget.longitude)}>
            <Text style={styles.linkText}>{t('guide.drive_there')}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
          {arrived ? (
            <View style={[styles.card, styles.arrivedCard]}>
              <Ionicons name="flag" size={36} color={C.accent} />
              <Text style={styles.arrivedTitle}>{t('guide.arrived')}</Text>
              <Text style={styles.arrivedText}>{t('guide.arrived_text')}</Text>
              <View style={styles.row}>
                <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation.getParent()?.navigate('Camera')} accessibilityRole="button">
                  <Ionicons name="camera" size={16} color={C.bg} />
                  <Text style={styles.primaryText}>{t('guide.identify_catch')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.secondaryBtn} onPress={() => navigation.goBack()} accessibilityRole="button">
                  <Text style={styles.secondaryText}>{t('guide.back_to_spot')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : farAway ? (
            /* On the road: the maps app does turn-by-turn; we show what is left. */
            <View style={styles.card}>
              <Text style={styles.stageLabel}>{t('guide.stage_road')}</Text>
              <Text style={styles.bigDistance}>{fmtDistance(km, false)}</Text>
              <Text style={styles.stageText}>
                {parking ? t(parking.kind === 'launch' ? 'guide.road_to_launch' : 'guide.road_to_parking') : t(byBoat ? 'guide.road_to_marina' : 'guide.road_to_spot')}
              </Text>
              <TouchableOpacity style={[styles.primaryBtn, { alignSelf: 'stretch', justifyContent: 'center', marginTop: 14 }]} onPress={() => directionsTo(driveTarget.latitude, driveTarget.longitude)} accessibilityRole="button">
                <Ionicons name="car" size={18} color={C.bg} />
                <Text style={styles.primaryText}>{t('guide.start_driving')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.secondaryBtn, { alignSelf: 'stretch', marginTop: 10 }]} onPress={() => wazeTo(driveTarget.latitude, driveTarget.longitude)} accessibilityRole="button">
                <Text style={styles.secondaryText}>{t('guide.start_waze')}</Text>
              </TouchableOpacity>
              <Text style={styles.hint}>{t('guide.road_hint', { km: DRIVE_KM })}</Text>
            </View>
          ) : (
            /* The last stretch: a compass that points from where the phone faces. */
            <View style={[styles.card, { alignItems: 'center' }]}>
              <Text style={styles.stageLabel}>{t(byBoat ? 'guide.stage_boat' : 'guide.stage_foot')}</Text>
              <View style={styles.compassRing}>
                {heading == null && <Text style={styles.northMark}>N</Text>}
                <Ionicons name="navigate" size={72} color={C.accent} style={{ transform: [{ rotate: `${arrowDeg - 45}deg` }] }} />
              </View>
              <Text style={styles.instruction}>{instruction}</Text>
              <Text style={styles.bigDistance}>{fmtDistance(km, byBoat)}</Text>
              {etaMins != null && (
                <Text style={styles.eta}>
                  <Ionicons name={byBoat ? 'boat-outline' : 'walk-outline'} size={13} /> {t(byBoat ? 'guide.eta_boat' : 'guide.eta_walk', { time: fmtMinutes(etaMins) })}
                  {speedKmh != null ? `  ·  ${byBoat ? `${(speedKmh / 1.852).toFixed(0)} kn` : `${speedKmh.toFixed(1)} km/h`}` : ''}
                </Text>
              )}
              {heading == null && <Text style={styles.hint}>{t('guide.no_compass')}</Text>}
              {heading != null && <Text style={styles.hint}>{t('guide.hold_flat')}</Text>}
              {accuracy != null && accuracy > 50 && <Text style={[styles.hint, { color: C.amber }]}>{t('guide.weak_gps')}</Text>}
              {!byBoat && <TouchableOpacity style={[styles.secondaryBtn, { marginTop: 12 }]} onPress={() => directionsTo(target.latitude, target.longitude, 'walking')} accessibilityRole="button">
                <Text style={styles.secondaryText}>{t('guide.walking_route')}</Text>
              </TouchableOpacity>}
            </View>
          )}

          {(!!spot.access || parking) && !arrived && (
            <View style={styles.noteCard}>
              <Ionicons name="information-circle-outline" size={16} color={C.blue} />
              <Text style={styles.noteText}>
                {parking ? t(parking.kind === 'launch' ? 'guide.note_launch' : 'guide.note_parking', { m: Math.round(kmBetween(parking, target) * 1000) }) + (spot.access ? ' ' : '') : ''}
                {spot.access}
              </Text>
            </View>
          )}

          <View style={styles.coordCard}>
            <View style={styles.coordItem}>
              <Ionicons name="locate" size={14} color={C.blue} />
              <Text style={styles.coordLabel}>{t('nav.you')}</Text>
              <Text style={styles.coordValue}>{pos ? `${pos.latitude.toFixed(5)}, ${pos.longitude.toFixed(5)}` : '—'}</Text>
            </View>
            <View style={styles.coordDivider} />
            <View style={styles.coordItem}>
              <Ionicons name="flag" size={14} color={C.accent} />
              <Text style={styles.coordLabel}>{t('nav.target')}</Text>
              <Text style={styles.coordValue}>{target.latitude.toFixed(5)}, {target.longitude.toFixed(5)}</Text>
            </View>
          </View>

          <View style={styles.mapWrap}>
            {!MAPS_READY ? <MapFallback style={styles.map} latitude={target.latitude} longitude={target.longitude} label={spot.name} /> : <MapView
              style={styles.map}
              initialRegion={{
                latitude: pos?.latitude ?? target.latitude,
                longitude: pos?.longitude ?? target.longitude,
                latitudeDelta: farAway ? 0.3 : 0.02,
                longitudeDelta: farAway ? 0.3 : 0.02,
              }}
              mapType="hybrid"
              showsUserLocation
              showsCompass
            >
              <Marker coordinate={target} pinColor={C.accent} title={spot.name} />
              {parking && <Marker coordinate={parking} pinColor={C.blue} title={t(parking.kind === 'launch' ? 'guide.launch_point' : 'guide.parking_point')} />}
              {pos && (
                <Polyline coordinates={[{ latitude: pos.latitude, longitude: pos.longitude }, target]} strokeColor={C.accent} strokeWidth={3} lineDashPattern={[6, 6]} />
              )}
            </MapView>}
          </View>
          <Text style={styles.footnote}>{t('guide.straight_line_note')}</Text>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, marginBottom: 4 },
  backBtn: { width: 38, height: 38, borderRadius: 10, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { color: C.sub, fontSize: 9, fontWeight: '700', letterSpacing: 2 },
  title: { color: C.text, fontSize: 18, fontWeight: '900', letterSpacing: 1 },
  gpsPill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 10, borderWidth: 1, borderColor: C.accent + '55', paddingHorizontal: 8, paddingVertical: 4, marginLeft: 8 },
  gpsPillWeak: { borderColor: C.amber + '88' },
  gpsText: { color: C.accent, fontSize: 11, fontWeight: '700' },

  center: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 },
  loadingText: { color: C.sub, fontSize: 13, marginTop: 16 },
  errorText: { color: C.red, fontSize: 14, textAlign: 'center', marginTop: 16 },
  retryBtn: { marginTop: 20, backgroundColor: C.accent, borderRadius: 10, paddingHorizontal: 24, paddingVertical: 10 },
  retryBtnText: { color: C.bg, fontSize: 12, fontWeight: '800', letterSpacing: 1.5 },
  linkBtn: { marginTop: 14 },
  linkText: { color: C.accent, fontSize: 13, fontWeight: '700' },

  card: { backgroundColor: C.card, borderRadius: 16, marginHorizontal: 16, padding: 18, borderWidth: 1, borderColor: C.border },
  stageLabel: { color: C.sub, fontSize: 10, fontWeight: '800', letterSpacing: 2, marginBottom: 8, alignSelf: 'stretch', textAlign: 'center' },
  stageText: { color: C.sub, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 6 },
  bigDistance: { color: C.text, fontSize: 34, fontWeight: '900', textAlign: 'center', marginTop: 4 },
  compassRing: { width: 170, height: 170, borderRadius: 85, borderWidth: 2, borderColor: C.accent + '55', alignItems: 'center', justifyContent: 'center', backgroundColor: C.surface, marginVertical: 8 },
  northMark: { position: 'absolute', top: 6, color: C.red, fontSize: 13, fontWeight: '900' },
  instruction: { color: C.accent, fontSize: 18, fontWeight: '800', textAlign: 'center', marginTop: 6 },
  eta: { color: C.sub, fontSize: 13, marginTop: 6, textAlign: 'center' },
  hint: { color: C.dim, fontSize: 12, textAlign: 'center', marginTop: 10, lineHeight: 17 },

  arrivedCard: { alignItems: 'center', borderColor: C.accent + '88' },
  arrivedTitle: { color: C.text, fontSize: 22, fontWeight: '900', marginTop: 8 },
  arrivedText: { color: C.sub, fontSize: 13, textAlign: 'center', lineHeight: 19, marginTop: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14, justifyContent: 'center' },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.accent, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12 },
  primaryText: { color: C.bg, fontSize: 14, fontWeight: '800' },
  secondaryBtn: { alignItems: 'center', borderRadius: 12, borderWidth: 1, borderColor: C.accent + '66', paddingHorizontal: 16, paddingVertical: 11 },
  secondaryText: { color: C.accent, fontSize: 14, fontWeight: '700' },

  noteCard: { flexDirection: 'row', gap: 8, marginHorizontal: 16, marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border },
  noteText: { flex: 1, color: C.sub, fontSize: 13, lineHeight: 19 },

  coordCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: 12, marginHorizontal: 16, marginTop: 10, padding: 12, borderWidth: 1, borderColor: C.border },
  coordItem: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  coordLabel: { color: C.dim, fontSize: 9, fontWeight: '800', letterSpacing: 1, marginLeft: 6, marginRight: 6 },
  coordValue: { color: C.sub, fontSize: 11, fontWeight: '600', flex: 1 },
  coordDivider: { width: 1, backgroundColor: C.border, alignSelf: 'stretch', marginHorizontal: 10 },

  mapWrap: { height: 260, marginHorizontal: 16, marginTop: 10, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: C.border },
  map: { flex: 1 },
  footnote: { color: C.dim, fontSize: 11, textAlign: 'center', marginTop: 8, marginHorizontal: 24 },
});
