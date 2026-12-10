import { Linking, Platform } from 'react-native';
import Constants from 'expo-constants';

/**
 * On Android, react-native-maps draws Google Maps and closes the app if no
 * Google Maps key was built in. iPhone uses Apple Maps, which needs no key.
 */
export const MAPS_READY =
  Platform.OS === 'ios' || !!Constants.expoConfig?.android?.config?.googleMaps?.apiKey;

/** Opens the phone's maps app at a point, with directions available there. */
export function openInMaps(latitude, longitude, label = '') {
  const q = `${latitude},${longitude}`;
  const url = Platform.OS === 'ios'
    ? `http://maps.apple.com/?ll=${q}&q=${encodeURIComponent(label || q)}`
    : `https://www.google.com/maps/search/?api=1&query=${q}`;
  return Linking.openURL(url);
}

/** Opens turn-by-turn directions to a point in the phone's maps app. */
export function directionsTo(latitude, longitude) {
  const q = `${latitude},${longitude}`;
  const url = Platform.OS === 'ios'
    ? `http://maps.apple.com/?daddr=${q}`
    : `https://www.google.com/maps/dir/?api=1&destination=${q}`;
  return Linking.openURL(url);
}
