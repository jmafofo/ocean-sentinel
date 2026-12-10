/**
 * Premium wording shared by the screens. No purchase link or price on iOS:
 * the App Store does not allow sending people to pay outside the app.
 */
import { Alert, Linking, Platform } from 'react-native';

export const PREMIUM_MESSAGE =
  'This AI feature is part of Ocean Sentinel Premium. Premium belongs to your UAEAngler account: ' +
  'once it is active, it switches on here automatically.';

export function showPremiumNeeded() {
  const buttons = [{ text: 'OK', style: 'cancel' }];
  if (Platform.OS === 'android') {
    buttons.push({ text: 'Learn more', onPress: () => Linking.openURL('https://uaeangler.com/ocean-sentinel#pricing') });
  }
  Alert.alert('Premium feature', PREMIUM_MESSAGE, buttons);
}
