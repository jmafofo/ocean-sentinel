import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { openInMaps, directionsTo } from '../services/maps';
import { t } from '../i18n';

/** Shown in place of the built-in map when it is not available on this phone. */
export default function MapFallback({ latitude, longitude, label, style }) {
  return (
    <View style={[styles.box, style]}>
      <Ionicons name="map-outline" size={30} color="#00d4aa" />
      <Text style={styles.coords}>{latitude.toFixed(4)}, {longitude.toFixed(4)}</Text>
      <View style={styles.row}>
        <TouchableOpacity style={styles.btn} onPress={() => openInMaps(latitude, longitude, label)} accessibilityRole="button">
          <Ionicons name="location-outline" size={16} color="#0a1628" />
          <Text style={styles.btnText}>{t('map.show_on_map')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.btn, styles.btnAlt]} onPress={() => directionsTo(latitude, longitude)} accessibilityRole="button">
          <Ionicons name="navigate-outline" size={16} color="#00d4aa" />
          <Text style={[styles.btnText, styles.btnAltText]}>{t('map.directions')}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center', gap: 10, padding: 18, backgroundColor: '#0f1e3a' },
  coords: { color: '#8ab4d4', fontSize: 13, letterSpacing: 1 },
  row: { flexDirection: 'row', gap: 10 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#00d4aa', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14 },
  btnAlt: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#00d4aa' },
  btnText: { color: '#0a1628', fontWeight: '700', fontSize: 14 },
  btnAltText: { color: '#00d4aa' },
});
