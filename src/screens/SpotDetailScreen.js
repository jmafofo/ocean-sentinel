import React from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView, Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { MAPS_READY, directionsTo, wazeTo } from '../services/maps';
import { kmBetween } from '../services/spots';
import MapFallback from '../components/MapFallback';
import MapView, { Marker } from 'react-native-maps';
import BiteIndexCard from '../components/BiteIndexCard';
import SpotAlertToggle from '../components/SpotAlertToggle';
import SpotPhotos from '../components/SpotPhotos';
import { t, dirIcon } from '../i18n';

const C = {
  bg: '#050e1f',
  surface: '#0a1628',
  card: '#0d1f3c',
  border: '#12305a',
  accent: '#00d4aa',
  blue: '#4fc3f7',
  text: '#ddeeff',
  sub: '#6a9fc0',
  dim: '#2a4a6a',
};

export default function SpotDetailScreen({ route, navigation }) {
  const { spot } = route.params ?? {};

  if (!spot) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <Text style={styles.emptyTitle}>{t('spot.not_found')}</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <Ionicons name={dirIcon('arrow-back')} size={20} color={C.text} />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.eyebrow}>// {spot.emirate.toUpperCase()}{spot.accessLabel ? ` · ${spot.accessLabel.toUpperCase()}` : ''}</Text>
            <Text style={styles.title}>{spot.name.toUpperCase()}</Text>
            {spot.community && <Text style={styles.communityTag}>{t('guide.added_by_anglers')}</Text>}
          </View>
        </View>

        {!!spot.photoUrl && <Image source={{ uri: spot.photoUrl }} style={styles.photo} resizeMode="cover" accessibilityLabel={spot.name} />}

        {spot.confirmed === false && (
          <View style={styles.warnCard}>
            <Ionicons name="warning-outline" size={16} color="#ffb74d" />
            <Text style={styles.warnText}>{t('guide.unconfirmed')}</Text>
          </View>
        )}

        {/* Map preview */}
        <View style={styles.mapWrap}>
          {!MAPS_READY ? <MapFallback style={styles.map} latitude={spot.latitude} longitude={spot.longitude} label={spot.name} /> : <MapView
            style={styles.map}
            initialRegion={{
              latitude: spot.latitude,
              longitude: spot.longitude,
              latitudeDelta: 0.08,
              longitudeDelta: 0.08,
            }}
            mapType="hybrid"
          >
            <Marker
              coordinate={{ latitude: spot.latitude, longitude: spot.longitude }}
              pinColor={C.accent}
            />
            {spot.parking && <Marker coordinate={spot.parking} pinColor={C.blue} title={t(spot.parking.kind === 'launch' ? 'guide.launch_point' : 'guide.parking_point')} />}
          </MapView>}
        </View>

        {/* Info */}
        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>◆ {t('spot.about')}</Text>
          <Text style={styles.infoDesc}>{spot.description}</Text>
          {!!spot.bestTime && (
            <View style={styles.factRow}>
              <Ionicons name="time-outline" size={14} color={C.blue} />
              <Text style={styles.factText}><Text style={styles.factLabel}>{t('guide.best_time')}: </Text>{spot.bestTime}</Text>
            </View>
          )}
          {spot.facilities?.length > 0 && (
            <View style={styles.factRow}>
              <Ionicons name="business-outline" size={14} color={C.blue} />
              <Text style={styles.factText}><Text style={styles.factLabel}>{t('guide.facilities')}: </Text>{spot.facilities.join(' · ')}</Text>
            </View>
          )}

          <View style={styles.coordRow}>
            <Ionicons name="navigate-outline" size={14} color={C.accent} />
            <Text style={styles.coordText}>
              {spot.latitude.toFixed(5)}°N, {spot.longitude.toFixed(5)}°E
            </Text>
          </View>
        </View>

        {spot.confirmed !== false && (
          <View style={styles.infoCard}>
            <Text style={styles.infoTitle}>◆ {t('guide.how_to_get_there')}</Text>
            {spot.parking ? (
              <>
                <Step n={1} text={t(spot.parking.kind === 'launch' ? 'guide.app_step_drive_launch' : 'guide.app_step_drive_parking')} />
                <Step n={2} text={t(spot.parking.kind === 'launch' ? 'guide.app_step_boat' : 'guide.app_step_walk', { m: Math.round(kmBetween(spot, spot.parking) * 1000) })} />
              </>
            ) : (
              <Step n={1} text={t(spot.byBoat ? 'guide.app_step_boat_only' : 'guide.app_step_drive')} />
            )}
            {!!spot.access && <Step n={spot.parking ? 3 : 2} text={spot.access} />}
            <View style={styles.dirRow}>
              <TouchableOpacity style={styles.dirBtn} onPress={() => directionsTo((spot.parking ?? spot).latitude, (spot.parking ?? spot).longitude)} accessibilityRole="button">
                <Ionicons name="car-outline" size={15} color={C.accent} />
                <Text style={styles.dirText}>{t('guide.drive_there')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.dirBtn} onPress={() => wazeTo((spot.parking ?? spot).latitude, (spot.parking ?? spot).longitude)} accessibilityRole="button">
                <Ionicons name="navigate-outline" size={15} color={C.accent} />
                <Text style={styles.dirText}>Waze</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {!!spot.tips && (
          <View style={styles.infoCard}>
            <Text style={styles.infoTitle}>◆ {t('guide.tips')}</Text>
            <Text style={styles.infoDesc}>{spot.tips}</Text>
          </View>
        )}

        <BiteIndexCard latitude={spot.latitude} longitude={spot.longitude} name={spot.name} />
        <SpotAlertToggle spot={spot} />
        <SpotPhotos spot={spot} />

        {/* Target species */}
        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>◆ {t('spot.target_species')}</Text>
          <View style={styles.speciesWrap}>
            {(spot.targetSpecies ?? []).map((s, i) => (
              <View key={i} style={styles.speciesPill}>
                <Ionicons name="fish-outline" size={12} color={C.accent} style={{ marginRight: 4 }} />
                <Text style={styles.speciesText}>{s}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Navigate CTA: the compass guide for the last stretch */}
        {spot.confirmed !== false && <TouchableOpacity
          style={styles.navBtn}
          onPress={() => navigation.navigate('SpotNavigation', { spot })}
          activeOpacity={0.88}
        >
          <Ionicons name="navigate" size={20} color={C.bg} style={{ marginRight: 8 }} />
          <Text style={styles.navBtnText}>{t('spot.navigate')}</Text>
        </TouchableOpacity>}
        {spot.confirmed !== false && <Text style={styles.navHint}>{t('guide.navigate_hint')}</Text>}

        <View style={{ height: 30 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Step({ n, text }) {
  return (
    <View style={styles.step}>
      <View style={styles.stepNum}><Text style={styles.stepNumText}>{n}</Text></View>
      <Text style={styles.stepText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyTitle: { color: C.text, fontSize: 17, fontWeight: '700' },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 4,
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
  title: { color: C.text, fontSize: 18, fontWeight: '900', letterSpacing: 1 },

  mapWrap: {
    marginHorizontal: 16,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: C.border,
    height: 220,
  },
  map: { flex: 1 },

  infoCard: {
    backgroundColor: C.card,
    borderRadius: 14,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: C.border,
  },
  infoTitle: {
    color: C.accent,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 2,
    marginBottom: 10,
  },
  infoDesc: { color: C.sub, fontSize: 13, lineHeight: 20 },
  coordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    backgroundColor: C.surface,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignSelf: 'flex-start',
  },
  coordText: { color: C.text, fontSize: 12, fontWeight: '600', marginLeft: 6 },

  speciesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  speciesPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.surface,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: C.border,
  },
  speciesText: { color: C.accent, fontSize: 12, fontWeight: '700' },

  navBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.accent,
    borderRadius: 14,
    marginHorizontal: 16,
    marginTop: 20,
    paddingVertical: 16,
    shadowColor: C.accent,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 8,
  },
  navBtnText: { color: C.bg, fontSize: 14, fontWeight: '900', letterSpacing: 1.5 },
  navHint: { color: C.sub, fontSize: 12, textAlign: 'center', marginTop: 8, marginHorizontal: 24, lineHeight: 18 },

  communityTag: { color: '#ffb74d', fontSize: 11, fontWeight: '700', marginTop: 2 },
  photo: { height: 180, marginHorizontal: 16, marginBottom: 12, borderRadius: 14, backgroundColor: C.card },
  warnCard: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginHorizontal: 16, marginBottom: 12, padding: 12,
    borderRadius: 12, borderWidth: 1, borderColor: '#ffb74d66', backgroundColor: '#ffb74d14',
  },
  warnText: { flex: 1, color: '#ffd9a0', fontSize: 13, lineHeight: 19 },
  factRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 10 },
  factText: { flex: 1, color: C.sub, fontSize: 13, lineHeight: 19 },
  factLabel: { color: C.text, fontWeight: '700' },
  step: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 10 },
  stepNum: { width: 22, height: 22, borderRadius: 11, backgroundColor: C.accent + '22', alignItems: 'center', justifyContent: 'center', marginRight: 10, marginTop: 1 },
  stepNumText: { color: C.accent, fontSize: 12, fontWeight: '800' },
  stepText: { flex: 1, color: C.sub, fontSize: 13, lineHeight: 20 },
  dirRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  dirBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: C.accent + '66', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  dirText: { color: C.accent, fontSize: 13, fontWeight: '700' },
});
