/**
 * 7-day fish biting index for a spot, from uaeangler.com/api/bite-index.
 * Free for everyone: it uses tide, moon, sun and weather data, no AI.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity, Share } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE } from '../config';
import { t } from '../i18n';

const C = { card: '#0d1f3c', border: '#12305a', accent: '#00d4aa', text: '#ddeeff', sub: '#6a9fc0', dim: '#2a4a6a' };
const TONE = { Excellent: '#00d4aa', Good: '#4fc3f7', Fair: '#f5c542', Poor: '#2a4a6a' };

function dayName(date, i) {
  if (i === 0) return t('bite.today');
  if (i === 1) return t('bite.tomorrow');
  const d = new Date(`${date}T12:00:00+04:00`);
  const day = ['bite.sun', 'bite.mon', 'bite.tue', 'bite.wed', 'bite.thu', 'bite.fri', 'bite.sat'][d.getUTCDay()];
  return t('bite.weekday_date', { day: t(day), date: d.getUTCDate() });
}

/** Excellent / Good / Fair / Poor come from the server in English. */
function labelText(label) {
  const key = { Excellent: 'bite.label_excellent', Good: 'bite.label_good', Fair: 'bite.label_fair', Poor: 'bite.label_poor' }[label];
  return key ? t(key) : label;
}

/** WhatsApp-ready message: the best day this week, a map pin, and where to get the app. */
function shareBestDay(days, name, latitude, longitude) {
  const i = days.reduce((b, d, k) => (d.score > days[b].score ? k : b), 0);
  const d = days[i], w = d.best[0];
  const message = t('bite.share_message', {
    spot: name || t('bite.this_spot'),
    day: `${dayName(d.date, i)}${w ? `, ${w.start}–${w.end}` : ''}`,
    score: d.score,
    label: labelText(d.label).toLowerCase(),
    map: `https://maps.google.com/?q=${latitude},${longitude}`,
    app: 'https://uaeangler.com/ocean-sentinel',
  });
  Share.share({ message }).catch(() => {});
}

export default function BiteIndexCard({ latitude, longitude, name }) {
  const [days, setDays] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(`${API_BASE}/api/bite-index?lat=${latitude}&lon=${longitude}`)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(d => { if (live) setDays(d.days); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [latitude, longitude]);

  if (failed) return null;
  return (
    <View style={s.card}>
      <Text style={s.title}>◆ {t('bite.title')}</Text>
      {!days ? <ActivityIndicator color={C.accent} /> : days.map((d, i) => (
        <View key={d.date} style={s.row}>
          <Text style={s.day}>{dayName(d.date, i)}</Text>
          <View style={s.barWrap}><View style={[s.bar, { width: `${d.score}%`, backgroundColor: TONE[d.label] }]} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.score}>{d.score} · {labelText(d.label)}</Text>
            <Text style={s.detail}>
              {d.best.length ? t('bite.best', { times: d.best.slice(0, 2).map(w => `${w.start}–${w.end}`).join(', ') }) : d.unsafeHours > 12 ? t('bite.too_rough') : t('bite.no_window')}
              {d.tides.high.length ? ` · ${t('bite.high_tide', { times: d.tides.high.join(', ') })}` : ''}
            </Text>
          </View>
        </View>
      ))}
      {days && days.length > 0 && (
        <TouchableOpacity style={s.share} onPress={() => shareBestDay(days, name, latitude, longitude)} activeOpacity={0.85}>
          <Ionicons name="logo-whatsapp" size={16} color={C.accent} />
          <Text style={s.shareText}>{t('bite.share')}</Text>
        </TouchableOpacity>
      )}
      <Text style={s.note}>{t('bite.note')}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  share: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 12, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: C.accent },
  shareText: { color: C.accent, fontSize: 13, fontWeight: '700' },
  card: { backgroundColor: C.card, borderRadius: 14, marginHorizontal: 16, marginTop: 12, padding: 16, borderWidth: 1, borderColor: C.border },
  title: { color: C.accent, fontSize: 10, fontWeight: '700', letterSpacing: 2, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.border },
  day: { color: C.text, fontSize: 13, fontWeight: '700', width: 74 },
  barWrap: { width: 56, height: 6, borderRadius: 3, backgroundColor: C.dim, overflow: 'hidden', marginRight: 10 },
  bar: { height: 6 },
  score: { color: C.text, fontSize: 13 },
  detail: { color: C.sub, fontSize: 11, marginTop: 2 },
  note: { color: C.sub, fontSize: 10, marginTop: 10, lineHeight: 14 },
});
