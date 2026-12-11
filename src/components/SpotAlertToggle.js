/** Bell switch: push a "go fishing" alert the evening before a strong biting day at this spot. */
import React, { useEffect, useState } from 'react';
import { TouchableOpacity, Text, StyleSheet, Alert, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isLoggedIn } from '../services/auth';
import { getSpotAlerts, setSpotAlert } from '../services/api';
import { registerForPushNotificationsAsync } from '../services/pushNotifications';
import { t } from '../i18n';

export default function SpotAlertToggle({ spot }) {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [onKey, setOnKey] = useState(null);

  useEffect(() => {
    let live = true;
    (async () => {
      const ok = await isLoggedIn().catch(() => false);
      if (!live) return;
      setSignedIn(ok);
      if (ok) {
        const keys = await getSpotAlerts().catch(() => []);
        // Alerts set before the app used the website's spot list are kept under the old key.
        const key = [spot.id, ...(spot.aliases ?? [])].find(k => keys.includes(k));
        if (live) { setOn(!!key); setOnKey(key ?? null); }
      }
    })();
    return () => { live = false; };
  }, [spot.id]);

  const toggle = async () => {
    if (!signedIn) { Alert.alert(t('alerts.sign_in_first'), t('alerts.sign_in_text')); return; }
    setBusy(true);
    try {
      if (!on) await registerForPushNotificationsAsync().catch(() => null);
      await setSpotAlert(on && onKey ? { ...spot, id: onKey } : spot, !on);
      setOnKey(on ? null : spot.id);
      setOn(!on);
      if (!on) Alert.alert(t('alerts.on_title'), t('alerts.on_text', { spot: spot.name }));
    } catch (e) {
      Alert.alert(t('alerts.not_changed'), e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={s.wrap}>
      <TouchableOpacity style={[s.btn, on && s.btnOn]} onPress={toggle} disabled={busy} activeOpacity={0.85}
        accessibilityRole="switch" accessibilityState={{ checked: on }}>
        <Ionicons name={on ? 'notifications' : 'notifications-outline'} size={18} color={on ? '#050e1f' : '#00d4aa'} style={{ marginRight: 8 }} />
        <Text style={[s.text, on && s.textOn]}>{on ? t('alerts.on_label') : t('alerts.off_label')}</Text>
      </TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { marginHorizontal: 16, marginTop: 12 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#00d4aa', borderRadius: 12, paddingVertical: 12 },
  btnOn: { backgroundColor: '#00d4aa' },
  text: { color: '#00d4aa', fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  textOn: { color: '#050e1f' },
});
