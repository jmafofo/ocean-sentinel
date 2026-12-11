/**
 * The cards a chat message can carry: photo, spot, location, fishing plan
 * (Going / Maybe / Can't) and poll, plus the quoted reply and reactions.
 */
import React from 'react';
import { View, Text, TouchableOpacity, Image, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { t, getLanguage } from '../i18n';
import { chatC as C } from './chatShared';

const loc = () => (getLanguage() === 'tl' ? 'fil' : getLanguage());

/** "Fri 12 Dec, 05:30" in the app's language. */
export function planTime(iso) {
  const d = new Date(iso);
  try { return d.toLocaleString(loc(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  catch { return d.toISOString().slice(0, 16).replace('T', ' '); }
}

/** One line describing a message, for replies and the chat list. */
export function previewText(kind, body) {
  switch (kind) {
    case 'photo': return `📷 ${body && body !== '📷 Photo' ? body : t('chat2.photo')}`;
    case 'spot': return `📍 ${t('chat2.spot')}`;
    case 'location': return `📍 ${t('chat2.location')}`;
    case 'plan': return `🎣 ${t('chat2.plan')}`;
    case 'poll': return `📊 ${t('chat2.poll')}`;
    case 'deleted': return t('chat.deleted');
    default: return body ?? '';
  }
}

export function ReplyQuote({ reply, name, mine, onPress, onClose }) {
  if (!reply) return null;
  return (
    <TouchableOpacity activeOpacity={0.8} onPress={onPress} disabled={!onPress} style={[s.quote, mine && s.quoteMine]}>
      <View style={{ flex: 1 }}>
        <Text style={[s.quoteName, mine && { color: C.bg }]} numberOfLines={1}>{name}</Text>
        <Text style={[s.quoteText, mine && { color: C.bg + 'cc' }]} numberOfLines={2}>{reply.deleted ? t('chat.deleted') : previewText(reply.kind, reply.body)}</Text>
      </View>
      {reply.photo_url ? <Image source={{ uri: reply.photo_url }} style={s.quoteThumb} /> : null}
      {onClose && (
        <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.cancel')}>
          <Ionicons name="close" size={18} color={C.sub} />
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  );
}

export function PhotoCard({ url, caption, mine, onOpen }) {
  return (
    <View>
      {url
        ? <TouchableOpacity activeOpacity={0.9} onPress={() => onOpen?.(url)} accessibilityRole="imagebutton" accessibilityLabel={t('chat2.photo')}><Image source={{ uri: url }} style={s.photo} resizeMode="cover" /></TouchableOpacity>
        : <View style={[s.photo, s.photoMissing]}><Ionicons name="image-outline" size={28} color={C.sub} /></View>}
      {caption && caption !== '📷 Photo' ? <Text style={[s.caption, mine && { color: C.bg }]}>{caption}</Text> : null}
    </View>
  );
}

export function PlaceCard({ kind, a, mine, onOpen, onDirections }) {
  const title = kind === 'spot' ? a?.name : (a?.label || t('chat2.shared_location'));
  return (
    <View style={[s.card, mine && s.cardMine]}>
      <TouchableOpacity style={s.placeRow} onPress={onOpen} accessibilityRole="button">
        <View style={s.placeIcon}><Ionicons name={kind === 'spot' ? 'fish' : 'location'} size={20} color={C.accent} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.cardTitle} numberOfLines={2}>{title}</Text>
          <Text style={s.cardSub}>{kind === 'spot' ? t('chat2.open_spot') : t('chat2.open_map')}</Text>
        </View>
      </TouchableOpacity>
      <TouchableOpacity style={s.cardBtn} onPress={onDirections} accessibilityRole="button">
        <Ionicons name="navigate" size={15} color={C.accent} />
        <Text style={s.cardBtnText}>{t('chat2.directions')}</Text>
      </TouchableOpacity>
    </View>
  );
}

const PLAN = [
  { key: 'going', label: 'chat2.going', icon: 'checkmark-circle' },
  { key: 'maybe', label: 'chat2.maybe', icon: 'help-circle' },
  { key: 'no', label: 'chat2.cant', icon: 'close-circle' },
];

export function PlanCard({ a, responses, mine, onAnswer, onOpenSpot }) {
  const counts = responses?.counts ?? {}, who = responses?.who ?? {};
  const past = a?.starts_at && Date.parse(a.starts_at) < Date.now() - 6 * 3600000;
  return (
    <View style={[s.card, mine && s.cardMine]}>
      <Text style={s.kicker}>🎣 {t('chat2.plan')}</Text>
      <Text style={s.cardTitle}>{a?.title}</Text>
      <View style={s.metaRow}><Ionicons name="time-outline" size={14} color={C.sub} /><Text style={s.meta}>{a?.starts_at ? planTime(a.starts_at) : ''}</Text></View>
      {a?.spot ? (
        <TouchableOpacity style={s.metaRow} onPress={onOpenSpot}><Ionicons name="location-outline" size={14} color={C.accent} /><Text style={[s.meta, { color: C.accent }]}>{a.spot.name}</Text></TouchableOpacity>
      ) : null}
      {a?.notes ? <Text style={s.notes}>{a.notes}</Text> : null}
      <View style={s.answerRow}>
        {PLAN.map(p => {
          const on = responses?.mine === p.key;
          return (
            <TouchableOpacity key={p.key} style={[s.answer, on && s.answerOn]} onPress={() => onAnswer(p.key)} disabled={past} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <Ionicons name={p.icon} size={15} color={on ? C.bg : C.accent} />
              <Text style={[s.answerText, on && { color: C.bg }]}>{t(p.label)}{counts[p.key] ? ` ${counts[p.key]}` : ''}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {who.going?.length ? <Text style={s.who} numberOfLines={3}>{t('chat2.going')}: {who.going.join(', ')}</Text> : null}
      {who.maybe?.length ? <Text style={s.who} numberOfLines={2}>{t('chat2.maybe')}: {who.maybe.join(', ')}</Text> : null}
      {past ? <Text style={s.who}>{t('chat2.plan_past')}</Text> : null}
    </View>
  );
}

export function PollCard({ a, responses, mine, onAnswer }) {
  const counts = responses?.counts ?? {};
  const total = Object.values(counts).reduce((x, y) => x + y, 0);
  return (
    <View style={[s.card, mine && s.cardMine]}>
      <Text style={s.kicker}>📊 {t('chat2.poll')}</Text>
      <Text style={s.cardTitle}>{a?.question}</Text>
      {(a?.options ?? []).map((o, i) => {
        const n = counts[String(i)] ?? 0, on = responses?.mine === String(i);
        const pct = total ? Math.round((n / total) * 100) : 0;
        return (
          <TouchableOpacity key={i} style={[s.option, on && s.optionOn]} onPress={() => onAnswer(String(i))} accessibilityRole="button" accessibilityState={{ selected: on }}>
            <View style={[s.optionBar, { width: `${pct}%` }]} />
            <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={16} color={C.accent} />
            <Text style={s.optionText} numberOfLines={2}>{o}</Text>
            <Text style={s.optionCount}>{n}</Text>
          </TouchableOpacity>
        );
      })}
      <Text style={s.who}>{t('chat2.votes', { n: total })}</Text>
    </View>
  );
}

export function Reactions({ list, mine, onToggle }) {
  if (!list?.length) return null;
  return (
    <View style={[s.reactions, mine ? { alignSelf: 'flex-end' } : { alignSelf: 'flex-start' }]}>
      {list.map(r => (
        <TouchableOpacity key={r.emoji} style={[s.reaction, r.mine && s.reactionMine]} onPress={() => onToggle(r.emoji)} accessibilityRole="button" accessibilityLabel={`${r.emoji} ${r.count}`}>
          <Text style={s.reactionText}>{r.emoji}{r.count > 1 ? ` ${r.count}` : ''}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  quote: { flexDirection: 'row', alignItems: 'center', gap: 8, borderLeftWidth: 3, borderLeftColor: C.amber, backgroundColor: '#00000033', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, marginBottom: 6 },
  quoteMine: { borderLeftColor: C.bg, backgroundColor: '#00000022' },
  quoteName: { color: C.amber, fontSize: 12, fontWeight: '800' },
  quoteText: { color: C.sub, fontSize: 13 },
  quoteThumb: { width: 36, height: 36, borderRadius: 6 },
  photo: { width: 230, height: 230, borderRadius: 12, backgroundColor: C.surface },
  photoMissing: { alignItems: 'center', justifyContent: 'center' },
  caption: { color: C.text, fontSize: 15, marginTop: 6, maxWidth: 230 },
  card: { width: 250, gap: 4 },
  cardMine: {},
  kicker: { color: C.amber, fontSize: 12, fontWeight: '800' },
  cardTitle: { color: C.text, fontSize: 16, fontWeight: '800' },
  cardSub: { color: C.sub, fontSize: 12 },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  placeIcon: { width: 40, height: 40, borderRadius: 10, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
  cardBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 10, borderWidth: 1, borderColor: C.accent + '66', paddingVertical: 8, marginTop: 6, backgroundColor: C.surface },
  cardBtnText: { color: C.accent, fontWeight: '800', fontSize: 13 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meta: { color: C.sub, fontSize: 13 },
  notes: { color: C.text, fontSize: 13, marginTop: 2 },
  answerRow: { flexDirection: 'row', gap: 6, marginTop: 8 },
  answer: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 10, borderWidth: 1, borderColor: C.accent + '66', paddingVertical: 8, backgroundColor: C.surface },
  answerOn: { backgroundColor: C.accent, borderColor: C.accent },
  answerText: { color: C.accent, fontWeight: '800', fontSize: 12 },
  who: { color: C.sub, fontSize: 12, marginTop: 4 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, borderWidth: 1, borderColor: C.border, paddingHorizontal: 10, paddingVertical: 9, marginTop: 6, overflow: 'hidden', backgroundColor: C.surface },
  optionOn: { borderColor: C.accent },
  optionBar: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: C.accent + '22' },
  optionText: { flex: 1, color: C.text, fontSize: 14 },
  optionCount: { color: C.sub, fontSize: 13, fontWeight: '700' },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: -4, marginBottom: 4, marginHorizontal: 6 },
  reaction: { backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 7, paddingVertical: 2 },
  reactionMine: { borderColor: C.accent },
  reactionText: { color: C.text, fontSize: 13 },
});
