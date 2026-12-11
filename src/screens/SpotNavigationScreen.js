/**
 * Ocean Sentinel's own GPS guide to a spot.
 * 1. Preview: the route and how long it takes, and a START button.
 * 2. On the road (or path): turn-by-turn instructions from a road route that
 *    follows the angler, re-routing when they leave it. It drives to where
 *    anglers park or launch when someone marked it.
 * 3. Last stretch: a live compass that turns with the phone, on foot or by boat.
 * 4. Arrival.
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, ScrollView, Linking, Vibration,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useKeepAwake } from 'expo-keep-awake';
import { MAPS_READY, directionsTo, wazeTo } from '../services/maps';
import { kmBetween } from '../services/spots';
import { fetchRoute, progressOn, stepAngle, stepText, fmtMetres } from '../services/route';
import MapFallback from '../components/MapFallback';
import MapView, { Marker, Polyline } from 'react-native-maps';
import * as Location from 'expo-location';
import { t, dirIcon } from '../i18n';

const C = {
  bg: '#050e1f', surface: '#0a1628', card: '#0d1f3c', border: '#12305a', accent: '#00d4aa',
  blue: '#4fc3f7', amber: '#ffb74d', red: '#ef5350', text: '#ddeeff', sub: '#6a9fc0', dim: '#2a4a6a',
};

/** Within this many metres (or the GPS accuracy, if worse) you are there. */
const ARRIVED_M = 40;
/** Closer than this in a straight line, the route is a walking one. */
const WALK_KM = 2;
const BOAT_KNOTS = 18;
const WALK_KMH = 4.5;
/** Off the route by more than this (or 1.5× the GPS accuracy) twice in a row: work out a new route. */
const OFF_ROUTE_M = 50;
const REROUTE_GAP_MS = 15000;
/** A buzz this far before each turn. */
const WARN_M = 150;

function bearingTo(a, b) {
  const rad = Math.PI / 180;
  const dLon = (b.longitude - a.longitude) * rad;
  const y = Math.sin(dLon) * Math.cos(b.latitude * rad);
  const x = Math.cos(a.latitude * rad) * Math.sin(b.latitude * rad) - Math.sin(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.cos(dLon);
  return (Math.atan2(y, x) / rad + 360) % 360;
}
const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const cardinal = deg => CARDINALS[Math.round(deg / 45) % 8];
const turnBy = (bearing, heading) => ((bearing - heading + 540) % 360) - 180;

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
const clock = secs => { const d = new Date(Date.now() + secs * 1000); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

export default function SpotNavigationScreen({ route: navRoute, navigation }) {
  useKeepAwake();
  const { spot } = navRoute.params ?? {};
  const [pos, setPos] = useState(null);
  const [heading, setHeading] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [phase, setPhase] = useState('preview'); // preview | road | final
  const [route, setRoute] = useState(null);
  const [routeState, setRouteState] = useState('idle'); // idle | loading | ok | none
  const [prog, setProg] = useState(null);
  const [rerouting, setRerouting] = useState(false);
  const subs = useRef([]);
  const mapRef = useRef(null);
  const progIndex = useRef(0);
  const offCount = useRef(0);
  const lastReroute = useRef(0);
  const warned = useRef(new Set());

  const target = { latitude: spot?.latitude ?? 0, longitude: spot?.longitude ?? 0 };
  const parking = spot?.parking ?? null;
  const byBoat = !!spot?.byBoat || parking?.kind === 'launch';
  // The road leg ends where anglers park or launch, when marked; otherwise as near the spot as the road goes.
  const legTarget = parking ?? target;

  const stopWatching = () => { subs.current.forEach(s => s?.remove?.()); subs.current = []; };

  const startWatching = useCallback(async () => {
    stopWatching();
    setErrorMsg(null);
    setLoading(true);
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') { setErrorMsg(t('nav.permission_denied_gps')); setLoading(false); return; }
    try {
      const first = await Location.getLastKnownPositionAsync();
      if (first) { setPos(first.coords); setLoading(false); }
      subs.current.push(await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1500, distanceInterval: 3 },
        loc => { setPos(loc.coords); setLoading(false); },
      ));
    } catch {
      setErrorMsg(t('guide.gps_failed')); setLoading(false); return;
    }
    try {
      subs.current.push(await Location.watchHeadingAsync(h => {
        const deg = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
        setHeading(Number.isFinite(deg) && deg >= 0 ? deg : null);
      }));
    } catch { setHeading(null); }
  }, []);

  useEffect(() => { startWatching(); return stopWatching; }, [startWatching]);

  const mode = pos && !parking && !byBoat && kmBetween(pos, target) <= WALK_KM ? 'foot' : 'car';

  const loadRoute = useCallback(async (from) => {
    setRouteState(s => (s === 'ok' ? s : 'loading'));
    const r = await fetchRoute(from, legTarget, mode);
    progIndex.current = 0; offCount.current = 0; warned.current = new Set();
    lastReroute.current = Date.now();
    setRoute(r);
    setRouteState(r ? 'ok' : 'none');
    return r;
  }, [legTarget.latitude, legTarget.longitude, mode]);

  // The route preview, as soon as we know where the angler is.
  const fetchedOnce = useRef(false);
  useEffect(() => {
    if (pos && !fetchedOnce.current) { fetchedOnce.current = true; loadRoute(pos); }
  }, [pos, loadRoute]);

  // Following the route: progress, turn warnings, leaving the route, reaching its end.
  useEffect(() => {
    if (phase !== 'road' || !route || !pos) return;
    const p = progressOn(route, pos, progIndex.current);
    progIndex.current = p.index;
    setProg(p);
    if (p.next && p.toNextM != null && p.toNextM < WARN_M && !warned.current.has(p.next.alongM)) {
      warned.current.add(p.next.alongM);
      Vibration.vibrate(p.next.type === 'arrive' ? [0, 250, 150, 250] : 300);
    }
    if (p.leftM < 40) { setPhase('final'); return; }
    if (p.offRouteM > Math.max(OFF_ROUTE_M, (pos.accuracy ?? 0) * 1.5)) {
      offCount.current += 1;
      if (offCount.current >= 2 && Date.now() - lastReroute.current > REROUTE_GAP_MS && !rerouting) {
        setRerouting(true);
        loadRoute(pos).finally(() => setRerouting(false));
      }
    } else offCount.current = 0;
    // Keep the map ahead of the driver, turned to the direction of travel.
    if (mapRef.current && MAPS_READY) {
      mapRef.current.animateCamera({
        center: { latitude: pos.latitude, longitude: pos.longitude },
        heading: pos.heading >= 0 && (pos.speed ?? 0) > 1.5 ? pos.heading : undefined,
        pitch: 45, zoom: route.mode === 'foot' ? 18 : 17,
      }, { duration: 800 });
    }
  }, [pos, phase, route]);

  const start = () => {
    if (route && pos) {
      const p = progressOn(route, pos, 0);
      if (p.leftM > 60) { progIndex.current = p.index; setProg(p); setPhase('road'); return; }
    }
    setPhase('final');
  };

  if (!spot) return null;

  const km = pos ? kmBetween(pos, target) : null;
  const metres = km != null ? km * 1000 : null;
  const accuracy = pos?.accuracy ?? null;
  const arrived = metres != null && metres <= Math.max(ARRIVED_M, Math.min(accuracy ?? 0, 100));
  const arriveKey = parking ? (parking.kind === 'launch' ? 'route.arrive_launch' : 'route.arrive_parking') : 'route.arrive_road_end';

  // Compass values for the last stretch.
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

  const leftSecs = route && prog ? route.duration * (prog.leftM / Math.max(1, route.distance)) : null;

  const header = (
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
  );

  const routeMap = (follow) => (
    <View style={[styles.mapWrap, follow && { height: 320 }]}>
      {!MAPS_READY ? <MapFallback style={styles.map} latitude={target.latitude} longitude={target.longitude} label={spot.name} /> : <MapView
        ref={mapRef}
        style={styles.map}
        initialRegion={{
          latitude: pos?.latitude ?? target.latitude, longitude: pos?.longitude ?? target.longitude,
          latitudeDelta: follow ? 0.01 : 0.2, longitudeDelta: follow ? 0.01 : 0.2,
        }}
        mapType={follow ? 'standard' : 'hybrid'}
        showsUserLocation
        showsCompass
        onMapReady={() => { if (!follow && route?.pts?.length && mapRef.current) mapRef.current.fitToCoordinates([...route.pts, target], { edgePadding: { top: 40, right: 40, bottom: 40, left: 40 }, animated: false }); }}
      >
        {route?.pts && <Polyline coordinates={route.pts} strokeColor={C.accent} strokeWidth={6} />}
        <Marker coordinate={target} pinColor={C.accent} title={spot.name} />
        {parking && <Marker coordinate={parking} pinColor={C.blue} title={t(parking.kind === 'launch' ? 'guide.launch_point' : 'guide.parking_point')} />}
      </MapView>}
    </View>
  );

  if (loading || errorMsg) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        {header}
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={C.accent} size="large" />
            <Text style={styles.loadingText}>{t('nav.acquiring')}</Text>
          </View>
        ) : (
          <View style={styles.center}>
            <Ionicons name="location-outline" size={48} color={C.red} />
            <Text style={styles.errorText}>{errorMsg}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={startWatching}><Text style={styles.retryBtnText}>{t('nav.retry')}</Text></TouchableOpacity>
            <TouchableOpacity style={styles.linkBtn} onPress={() => Linking.openSettings()}><Text style={styles.linkText}>{t('guide.open_settings')}</Text></TouchableOpacity>
            <TouchableOpacity style={styles.linkBtn} onPress={() => directionsTo(legTarget.latitude, legTarget.longitude)}><Text style={styles.linkText}>{t('guide.drive_there')}</Text></TouchableOpacity>
          </View>
        )}
      </SafeAreaView>
    );
  }

  // ── 2. On the road: turn by turn ──
  if (phase === 'road' && route && !arrived) {
    const next = prog?.next;
    const upcoming = prog ? route.steps.filter(s => s.alongM > (route.along[prog.index] ?? 0) + 5 && s.type !== 'depart').slice(0, 4) : [];
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.turnBanner}>
          <Ionicons name={next?.type === 'arrive' ? 'flag' : next?.modifier === 'uturn' ? 'return-up-back' : 'arrow-up'} size={52} color={C.bg}
            style={next?.type === 'arrive' || next?.modifier === 'uturn' ? undefined : { transform: [{ rotate: `${stepAngle(next)}deg` }] }} />
          <View style={{ flex: 1, marginLeft: 14 }}>
            <Text style={styles.turnDist}>{rerouting ? t('route.recalculating') : fmtMetres(prog?.toNextM)}</Text>
            {!rerouting && <Text style={styles.turnText} numberOfLines={2}>{stepText(next, arriveKey)}</Text>}
          </View>
        </View>
        {prog?.after && prog.after.alongM - (next?.alongM ?? 0) < 300 && (
          <View style={styles.thenBar}>
            <Text style={styles.thenText}>{t('route.then')} </Text>
            <Ionicons name="arrow-up" size={16} color={C.text} style={{ transform: [{ rotate: `${stepAngle(prog.after)}deg` }] }} />
            <Text style={styles.thenText} numberOfLines={1}> {stepText(prog.after, arriveKey)}</Text>
          </View>
        )}
        <ScrollView contentContainerStyle={{ paddingBottom: 16 }}>
          {MAPS_READY ? routeMap(true) : (
            /* No map on this phone: the next turns as a list. */
            <View style={styles.card}>
              <Text style={styles.stageLabel}>{t('route.coming_up')}</Text>
              {upcoming.map((s, i) => (
                <View key={i} style={styles.stepRow}>
                  <Ionicons name={s.type === 'arrive' ? 'flag' : 'arrow-up'} size={18} color={C.accent} style={s.type === 'arrive' ? undefined : { transform: [{ rotate: `${stepAngle(s)}deg` }] }} />
                  <Text style={styles.stepRowText} numberOfLines={2}>{stepText(s, arriveKey)}</Text>
                  <Text style={styles.stepRowDist}>{fmtMetres(s.alongM - (route.along[prog.index] ?? 0))}</Text>
                </View>
              ))}
            </View>
          )}
          {prog && prog.offRouteM > OFF_ROUTE_M && !rerouting && <Text style={[styles.hint, { color: C.amber }]}>{t('route.off_route')}</Text>}
          <Text style={styles.footnote}>{t('route.attribution')}</Text>
        </ScrollView>
        <View style={styles.bottomBar}>
          <View style={{ flex: 1 }}>
            <Text style={styles.bottomBig}>{leftSecs != null ? fmtMinutes(leftSecs / 60) : ''}</Text>
            <Text style={styles.bottomSmall}>{prog ? `${fmtMetres(prog.leftM)} · ${t('route.arrive_at', { time: clock(leftSecs ?? 0) })}` : ''}</Text>
          </View>
          <TouchableOpacity style={styles.stopBtn} onPress={() => setPhase('preview')} accessibilityRole="button">
            <Text style={styles.stopText}>{t('route.stop')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {header}
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        {arrived ? (
          /* ── 4. Arrived ── */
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
        ) : phase === 'preview' ? (
          /* ── 1. Preview and START ── */
          <View style={styles.card}>
            <Text style={styles.stageLabel}>{t('route.your_route')}</Text>
            {routeState === 'loading' || routeState === 'idle' ? (
              <View style={{ alignItems: 'center', paddingVertical: 10 }}>
                <ActivityIndicator color={C.accent} />
                <Text style={styles.stageText}>{t('route.finding')}</Text>
              </View>
            ) : routeState === 'ok' ? (
              <>
                <Text style={styles.bigDistance}>{fmtMinutes(route.duration / 60)}</Text>
                <Text style={styles.stageText}>
                  {t(route.mode === 'foot' ? 'route.summary_walk' : 'route.summary_drive', { d: fmtMetres(route.distance) })}
                  {parking ? ` ${t(parking.kind === 'launch' ? 'route.to_launch' : 'route.to_parking')}` : ''}
                </Text>
                {(parking || byBoat || route.endGap > 150) && (
                  <Text style={styles.stageText}>
                    {byBoat ? t('route.then_boat', { d: fmtDistance(kmBetween(legTarget, target) || route.endGap / 1000, true) })
                      : t('route.then_walk', { d: fmtMetres(parking ? kmBetween(parking, target) * 1000 : route.endGap) })}
                  </Text>
                )}
              </>
            ) : (
              <Text style={styles.stageText}>{t('route.no_route')}</Text>
            )}
            <TouchableOpacity style={[styles.startBtn, routeState === 'loading' && { opacity: 0.6 }]} onPress={start} disabled={routeState === 'loading' || routeState === 'idle'} accessibilityRole="button">
              <Ionicons name="navigate" size={22} color={C.bg} />
              <Text style={styles.startText}>{t('route.start')}</Text>
            </TouchableOpacity>
            <View style={[styles.row, { marginTop: 10 }]}>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => directionsTo(legTarget.latitude, legTarget.longitude)} accessibilityRole="button">
                <Text style={styles.secondaryText}>{t('route.google_maps')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => wazeTo(legTarget.latitude, legTarget.longitude)} accessibilityRole="button">
                <Text style={styles.secondaryText}>Waze</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          /* ── 3. Last stretch: compass ── */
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
                {t(byBoat ? 'guide.eta_boat' : 'guide.eta_walk', { time: fmtMinutes(etaMins) })}
                {speedKmh != null ? `  ·  ${byBoat ? `${(speedKmh / 1.852).toFixed(0)} kn` : `${speedKmh.toFixed(1)} km/h`}` : ''}
              </Text>
            )}
            <Text style={styles.hint}>{t(heading == null ? 'guide.no_compass' : 'guide.hold_flat')}</Text>
            {accuracy != null && accuracy > 50 && <Text style={[styles.hint, { color: C.amber }]}>{t('guide.weak_gps')}</Text>}
            <TouchableOpacity style={[styles.secondaryBtn, { marginTop: 12 }]} onPress={() => setPhase('preview')} accessibilityRole="button">
              <Text style={styles.secondaryText}>{t('route.stop')}</Text>
            </TouchableOpacity>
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

        {routeMap(false)}
        <Text style={styles.footnote}>{route ? t('route.attribution') : t('guide.straight_line_note')}</Text>
      </ScrollView>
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
  startBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: C.accent, borderRadius: 16, paddingVertical: 18, marginTop: 16 },
  startText: { color: C.bg, fontSize: 20, fontWeight: '900', letterSpacing: 3 },

  compassRing: { width: 170, height: 170, borderRadius: 85, borderWidth: 2, borderColor: C.accent + '55', alignItems: 'center', justifyContent: 'center', backgroundColor: C.surface, marginVertical: 8 },
  northMark: { position: 'absolute', top: 6, color: C.red, fontSize: 13, fontWeight: '900' },
  instruction: { color: C.accent, fontSize: 18, fontWeight: '800', textAlign: 'center', marginTop: 6 },
  eta: { color: C.sub, fontSize: 13, marginTop: 6, textAlign: 'center' },
  hint: { color: C.dim, fontSize: 12, textAlign: 'center', marginTop: 10, lineHeight: 17, marginHorizontal: 16 },

  turnBanner: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.accent, paddingHorizontal: 18, paddingVertical: 16 },
  turnDist: { color: C.bg, fontSize: 30, fontWeight: '900' },
  turnText: { color: C.bg, fontSize: 17, fontWeight: '700', marginTop: 2 },
  thenBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0b8f75', paddingHorizontal: 18, paddingVertical: 8 },
  thenText: { color: C.text, fontSize: 14, fontWeight: '700', flexShrink: 1 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.border },
  stepRowText: { flex: 1, color: C.text, fontSize: 14 },
  stepRowDist: { color: C.sub, fontSize: 13, fontWeight: '700' },
  bottomBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.border, paddingHorizontal: 18, paddingVertical: 14 },
  bottomBig: { color: C.accent, fontSize: 22, fontWeight: '900' },
  bottomSmall: { color: C.sub, fontSize: 13, marginTop: 2 },
  stopBtn: { backgroundColor: C.red, borderRadius: 12, paddingHorizontal: 22, paddingVertical: 12 },
  stopText: { color: '#fff', fontSize: 15, fontWeight: '900', letterSpacing: 1 },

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
  mapWrap: { height: 260, marginHorizontal: 16, marginTop: 10, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: C.border },
  map: { flex: 1 },
  footnote: { color: C.dim, fontSize: 11, textAlign: 'center', marginTop: 8, marginHorizontal: 24 },
});
