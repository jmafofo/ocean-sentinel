/**
 * 7-day fish biting index for a spot, from uaeangler.com/api/bite-index.
 * Free for everyone: it uses tide, moon, sun and weather data, no AI.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { API_BASE } from '../config';

const C = { card: '#0d1f3c', border: '#12305a', accent: '#00d4aa', text: '#ddeeff', sub: '#6a9fc0', dim: '#2a4a6a' };
const TONE = { Excellent: '#00d4aa', Good: '#4fc3f7', Fair: '#f5c542', Poor: '#2a4a6a' };

function dayName(date, i) {
  if (i === 0) return 'Today';
  if (i === 1) return 'Tomorrow';
  const d = new Date(`${date}T12:00:00+04:00`);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()] + ' ' + d.getUTCDate();
}

export default function BiteIndexCard({ latitude, longitude }) {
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
      <Text style={s.title}>◆ FISH BITING INDEX</Text>
      {!days ? <ActivityIndicator color={C.accent} /> : days.map((d, i) => (
        <View key={d.date} style={s.row}>
          <Text style={s.day}>{dayName(d.date, i)}</Text>
          <View style={s.barWrap}><View style={[s.bar, { width: `${d.score}%`, backgroundColor: TONE[d.label] }]} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.score}>{d.score} · {d.label}</Text>
            <Text style={s.detail}>
              {d.best.length ? `Best ${d.best.slice(0, 2).map(w => `${w.start}–${w.end}`).join(', ')}` : d.unsafeHours > 12 ? 'Too windy or rough' : 'No standout window'}
              {d.tides.high.length ? ` · High ${d.tides.high.join(', ')}` : ''}
            </Text>
          </View>
        </View>
      ))}
      <Text style={s.note}>From tide, moon, dawn and dusk, and pressure, cut for wind and waves. A guide, not a promise.</Text>
    </View>
  );
}

const s = StyleSheet.create({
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
