/** Colours and helpers shared by the chat screens. */
import { getLanguage } from '../i18n';

export const chatC = {
  bg: '#050e1f', surface: '#0a1628', card: '#0d1f3c', border: '#12305a', accent: '#00d4aa',
  blue: '#4fc3f7', amber: '#ffb74d', red: '#ef5350', text: '#ddeeff', sub: '#6a9fc0', dim: '#2a4a6a',
};

const pad = n => String(n).padStart(2, '0');

/** "14:05" today, otherwise a short date in the app's language. */
export function timeLabel(iso) {
  if (!iso) return '';
  const d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  try { return d.toLocaleDateString(getLanguage() === 'tl' ? 'fil' : getLanguage(), { day: 'numeric', month: 'short' }); }
  catch { return `${d.getDate()}/${d.getMonth() + 1}`; }
}

/**
 * Asks to connect with someone (anglers chat once both have accepted).
 * On iOS a short note can go with the request. Calls onDone(status).
 */
export function askToConnect(person, onDone) {
  const { Alert, Platform } = require('react-native');
  const { t } = require('../i18n');
  const { requestConnection } = require('../services/api');
  const name = person.display_name || (person.username ? `@${person.username}` : '');
  const send = async (note) => {
    try {
      const status = await requestConnection({ userId: person.id, note: note?.trim() || undefined });
      Alert.alert(status === 'accepted' ? t('conn.now_connected') : t('conn.sent_title'), status === 'accepted' ? t('conn.can_chat', { name }) : t('conn.sent', { name }));
      onDone?.(status);
    } catch (e) { Alert.alert(t('conn.not_sent'), e.message); }
  };
  if (Platform.OS === 'ios') {
    Alert.prompt(t('conn.connect_with', { name }), t('conn.why_note'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('conn.send'), onPress: send },
    ], 'plain-text', '');
  } else {
    Alert.alert(t('conn.connect_with', { name }), t('conn.why'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('conn.send'), onPress: () => send() },
    ]);
  }
}
