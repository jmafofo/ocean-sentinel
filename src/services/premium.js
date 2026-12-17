/**
 * What the app shows when an AI feature's allowance is used up. Every account
 * gets a free allowance of fish IDs and water checks; Premium, paid on the
 * website, raises it. No price and no purchase link on iOS: the App Store does
 * not allow sending people to pay outside the app.
 */
import { Alert, Linking, Platform } from 'react-native';
import { t, getLanguage } from '../i18n';

/** Error message thrown by the API helpers when the server answers 402, or 429 for an allowance. */
export const ALLOWANCE_USED = 'ALLOWANCE_USED';

export function allowanceError(body) {
  const err = new Error(ALLOWANCE_USED);
  err.allowance = body || {};
  return err;
}

function formatDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString(getLanguage(), { day: 'numeric', month: 'long' });
  } catch {
    return String(iso).slice(0, 10);
  }
}

/** info: the server's allowance answer ({ feature, allowance, resetsAt, premiumRequired }). */
export function showAllowanceUsed(info = {}) {
  const feature = info.feature === 'pollution' ? 'pollution' : 'identify';
  const date = formatDate(info.resetsAt);
  let body;
  if (!info.allowanceUsed) body = t('premium.needed');
  else if (info.premiumRequired === false) body = t('premium.fair_use', { n: info.allowance ?? '', date });
  else body = t(`premium.free_used_${feature}`, { n: info.allowance ?? 5, date });
  const buttons = [{ text: 'OK', style: 'cancel' }];
  if (Platform.OS === 'android' && info.premiumRequired !== false) {
    buttons.push({ text: t('premium.learn_more'), onPress: () => Linking.openURL('https://uaeangler.com/ocean-sentinel#pricing') });
  }
  Alert.alert(t('premium.limit_title'), body, buttons);
}
