/**
 * Bottom sheets for the chat composer: the attach menu, a spot picker,
 * a fishing plan (title, day, time, spot, notes) and a poll.
 */
import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, TextInput, TouchableOpacity, Modal, StyleSheet, ScrollView, FlatList, KeyboardAvoidingView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { t, getLanguage } from '../i18n';
import { getCachedSpots } from '../services/spots';
import { chatC as C } from './chatShared';

function Sheet({ visible, title, onClose, children }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <TouchableOpacity style={s.backdrop} activeOpacity={1} onPress={onClose} accessibilityLabel={t('common.cancel')} />
        <View style={s.sheet}>
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle}>{title}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.cancel')}><Ionicons name="close" size={22} color={C.sub} /></TouchableOpacity>
          </View>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const ATTACH = [
  { key: 'photo', icon: 'images', label: 'chat2.attach_photo' },
  { key: 'camera', icon: 'camera', label: 'chat2.attach_camera' },
  { key: 'spot', icon: 'fish', label: 'chat2.attach_spot' },
  { key: 'location', icon: 'location', label: 'chat2.attach_location' },
  { key: 'plan', icon: 'calendar', label: 'chat2.attach_plan' },
  { key: 'poll', icon: 'stats-chart', label: 'chat2.attach_poll' },
];

export function AttachSheet({ visible, onClose, onPick }) {
  return (
    <Sheet visible={visible} title={t('chat2.share')} onClose={onClose}>
      <View style={s.grid}>
        {ATTACH.map(a => (
          <TouchableOpacity key={a.key} style={s.gridItem} onPress={() => onPick(a.key)} accessibilityRole="button">
            <View style={s.gridIcon}><Ionicons name={a.icon} size={24} color={C.accent} /></View>
            <Text style={s.gridText}>{t(a.label)}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </Sheet>
  );
}

/** Pick a spot from the guide. onPick({ slug, name, lat, lon }) */
export function SpotSheet({ visible, onClose, onPick, title }) {
  const [spots, setSpots] = useState([]);
  const [q, setQ] = useState('');
  useEffect(() => { if (visible) getCachedSpots().then(setSpots).catch(() => {}); }, [visible]);
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (n ? spots.filter(x => `${x.name} ${x.emirate ?? ''}`.toLowerCase().includes(n)) : spots).slice(0, 80);
  }, [spots, q]);
  return (
    <Sheet visible={visible} title={title ?? t('chat2.attach_spot')} onClose={onClose}>
      <TextInput style={s.input} value={q} onChangeText={setQ} placeholder={t('chat2.search_spots')} placeholderTextColor={C.dim} />
      <FlatList
        style={{ maxHeight: 360 }}
        data={list}
        keyExtractor={x => x.id}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <TouchableOpacity style={s.row} onPress={() => onPick({ slug: item.id, name: item.name, lat: item.latitude, lon: item.longitude })}>
            <Ionicons name="location-outline" size={18} color={C.accent} />
            <View style={{ flex: 1 }}>
              <Text style={s.rowTitle}>{item.name}</Text>
              {item.emirate ? <Text style={s.rowSub}>{item.emirate}</Text> : null}
            </View>
          </TouchableOpacity>
        )}
      />
    </Sheet>
  );
}

const pad = n => String(n).padStart(2, '0');
const dayLabel = (d, i) => {
  if (i === 0) return t('chat2.today');
  if (i === 1) return t('chat2.tomorrow');
  try { return d.toLocaleDateString(getLanguage() === 'tl' ? 'fil' : getLanguage(), { weekday: 'short', day: 'numeric' }); }
  catch { return `${d.getDate()}/${d.getMonth() + 1}`; }
};

/** onSend({ title, starts_at, spot, notes }) */
export function PlanSheet({ visible, onClose, onSend }) {
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i); return d; }), [visible]);
  const [title, setTitle] = useState('');
  const [day, setDay] = useState(1);
  const [hour, setHour] = useState(5);
  const [minute, setMinute] = useState(0);
  const [spot, setSpot] = useState(null);
  const [notes, setNotes] = useState('');
  const [picking, setPicking] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (visible) { setTitle(''); setDay(1); setHour(5); setMinute(0); setSpot(null); setNotes(''); setErr(''); } }, [visible]);

  const submit = () => {
    if (!title.trim()) { setErr(t('chat2.plan_title_needed')); return; }
    const at = new Date(days[day]); at.setHours(hour, minute, 0, 0);
    if (at.getTime() < Date.now() - 600000) { setErr(t('chat2.plan_in_past')); return; }
    onSend({ title: title.trim(), starts_at: at.toISOString(), spot, notes: notes.trim() || undefined });
  };

  return (
    <Sheet visible={visible} title={t('chat2.new_plan')} onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 520 }}>
        <Text style={s.label}>{t('chat2.plan_what')}</Text>
        <TextInput style={s.input} value={title} onChangeText={setTitle} maxLength={80} placeholder={t('chat2.plan_title_ph')} placeholderTextColor={C.dim} />
        <Text style={s.label}>{t('chat2.plan_day')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {days.map((d, i) => (
            <TouchableOpacity key={i} style={[s.chip, day === i && s.chipOn]} onPress={() => setDay(i)}><Text style={[s.chipText, day === i && s.chipTextOn]}>{dayLabel(d, i)}</Text></TouchableOpacity>
          ))}
        </ScrollView>
        <Text style={s.label}>{t('chat2.plan_time')}</Text>
        <View style={s.timeRow}>
          <TouchableOpacity style={s.step} onPress={() => setHour(h => (h + 23) % 24)} accessibilityLabel="-1 h"><Ionicons name="remove" size={18} color={C.accent} /></TouchableOpacity>
          <Text style={s.time}>{pad(hour)}:{pad(minute)}</Text>
          <TouchableOpacity style={s.step} onPress={() => setHour(h => (h + 1) % 24)} accessibilityLabel="+1 h"><Ionicons name="add" size={18} color={C.accent} /></TouchableOpacity>
          <View style={{ flexDirection: 'row', gap: 4, marginLeft: 8 }}>
            {[0, 15, 30, 45].map(m => (
              <TouchableOpacity key={m} style={[s.chip, minute === m && s.chipOn]} onPress={() => setMinute(m)}><Text style={[s.chipText, minute === m && s.chipTextOn]}>:{pad(m)}</Text></TouchableOpacity>
            ))}
          </View>
        </View>
        <Text style={s.label}>{t('chat2.plan_where')}</Text>
        <TouchableOpacity style={[s.input, s.pickRow]} onPress={() => setPicking(true)}>
          <Ionicons name="location-outline" size={16} color={spot ? C.accent : C.dim} />
          <Text style={{ flex: 1, color: spot ? C.text : C.dim }}>{spot?.name ?? t('chat2.choose_spot')}</Text>
          {spot && <TouchableOpacity onPress={() => setSpot(null)} hitSlop={8}><Ionicons name="close" size={16} color={C.sub} /></TouchableOpacity>}
        </TouchableOpacity>
        <Text style={s.label}>{t('chat2.plan_notes')}</Text>
        <TextInput style={[s.input, { minHeight: 60 }]} value={notes} onChangeText={setNotes} maxLength={500} multiline placeholder={t('chat2.plan_notes_ph')} placeholderTextColor={C.dim} />
        {err ? <Text style={s.err}>{err}</Text> : null}
        <TouchableOpacity style={s.primary} onPress={submit}><Text style={s.primaryText}>{t('chat2.send_plan')}</Text></TouchableOpacity>
      </ScrollView>
      <SpotSheet visible={picking} onClose={() => setPicking(false)} onPick={x => { setSpot(x); setPicking(false); }} title={t('chat2.choose_spot')} />
    </Sheet>
  );
}

/** onSend({ question, options }) */
export function PollSheet({ visible, onClose, onSend }) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [err, setErr] = useState('');
  useEffect(() => { if (visible) { setQuestion(''); setOptions(['', '']); setErr(''); } }, [visible]);
  const submit = () => {
    const opts = options.map(o => o.trim()).filter(Boolean);
    if (!question.trim()) { setErr(t('chat2.poll_question_needed')); return; }
    if (opts.length < 2 || new Set(opts.map(o => o.toLowerCase())).size !== opts.length) { setErr(t('chat2.poll_options_needed')); return; }
    onSend({ question: question.trim(), options: opts });
  };
  return (
    <Sheet visible={visible} title={t('chat2.new_poll')} onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 520 }}>
        <Text style={s.label}>{t('chat2.poll_question')}</Text>
        <TextInput style={s.input} value={question} onChangeText={setQuestion} maxLength={200} placeholder={t('chat2.poll_question_ph')} placeholderTextColor={C.dim} />
        <Text style={s.label}>{t('chat2.poll_options')}</Text>
        {options.map((o, i) => (
          <View key={i} style={s.pickRow}>
            <TextInput style={[s.input, { flex: 1 }]} value={o} maxLength={80} onChangeText={v => setOptions(xs => xs.map((x, j) => (j === i ? v : x)))} placeholder={t('chat2.poll_option_n', { n: i + 1 })} placeholderTextColor={C.dim} />
            {options.length > 2 && <TouchableOpacity onPress={() => setOptions(xs => xs.filter((_, j) => j !== i))} hitSlop={8} accessibilityLabel={t('chat2.remove_option')}><Ionicons name="close-circle" size={20} color={C.sub} /></TouchableOpacity>}
          </View>
        ))}
        {options.length < 6 && (
          <TouchableOpacity style={s.addOpt} onPress={() => setOptions(xs => [...xs, ''])}><Ionicons name="add" size={16} color={C.accent} /><Text style={s.addOptText}>{t('chat2.poll_add_option')}</Text></TouchableOpacity>
        )}
        {err ? <Text style={s.err}>{err}</Text> : null}
        <TouchableOpacity style={s.primary} onPress={submit}><Text style={s.primaryText}>{t('chat2.send_poll')}</Text></TouchableOpacity>
      </ScrollView>
    </Sheet>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#0008' },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: 30, borderTopWidth: 1, borderColor: C.border },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sheetTitle: { color: C.text, fontSize: 18, fontWeight: '900' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 16 },
  gridItem: { width: '33.33%', alignItems: 'center', gap: 6 },
  gridIcon: { width: 56, height: 56, borderRadius: 16, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  gridText: { color: C.text, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  label: { color: C.sub, fontSize: 12, fontWeight: '800', marginTop: 12, marginBottom: 6 },
  input: { backgroundColor: C.card, borderRadius: 10, borderWidth: 1, borderColor: C.border, color: C.text, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, marginBottom: 6 },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: C.border },
  rowTitle: { color: C.text, fontSize: 15, fontWeight: '700' },
  rowSub: { color: C.sub, fontSize: 12 },
  chip: { borderRadius: 14, borderWidth: 1, borderColor: C.border, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: C.card },
  chipOn: { backgroundColor: C.accent, borderColor: C.accent },
  chipText: { color: C.text, fontSize: 13, fontWeight: '700' },
  chipTextOn: { color: C.bg },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  step: { width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card },
  time: { color: C.text, fontSize: 22, fontWeight: '900', minWidth: 70, textAlign: 'center' },
  addOpt: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 },
  addOptText: { color: C.accent, fontWeight: '800' },
  err: { color: C.red, marginTop: 8 },
  primary: { backgroundColor: C.accent, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 14 },
  primaryText: { color: C.bg, fontWeight: '900', fontSize: 15 },
});
