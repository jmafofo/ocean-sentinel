/**
 * One chat, direct or group, for planning fishing together: text, replies,
 * reactions, photos, spots, live location, fishing plans (Going / Maybe /
 * Can't) and polls. New messages are fetched every few seconds while open;
 * scrolling up loads older ones. Hold a message to react, reply, report it,
 * or delete your own.
 */
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet, Alert, Modal, Image,
  KeyboardAvoidingView, Platform, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { getUser } from '../services/auth';
import {
  fetchMessages, fetchOlderMessages, sendMessage, deleteMessage, markConversationRead, fetchConversationMembers,
  leaveConversation, reportContent, blockUser, fetchConversations, uploadChatPhoto, reactToMessage,
  respondToMessage, muteChat, fetchChatSettings,
} from '../services/api';
import { findSpotByKey } from '../services/spots';
import { openInMaps, directionsTo } from '../services/maps';
import { t, dirIcon } from '../i18n';
import { chatC as C, timeLabel } from './chatShared';
import { ReplyQuote, PhotoCard, PlaceCard, PlanCard, PollCard, Reactions } from './chatCards';
import { AttachSheet, SpotSheet, PlanSheet, PollSheet } from './chatSheets';

const POLL_MS = 4000;
const EMOJI = ['👍', '❤️', '😂', '🎣', '🐟', '🔥', '😮', '🙏'];
const REPORT_REASONS = [
  { key: 'report.reason_spam', category: 'spam' },
  { key: 'report.reason_abuse', category: 'abuse' },
  { key: 'report.reason_other', category: 'other' },
];
const pad = n => String(n).padStart(2, '0');
const clock = iso => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/** Keeps older pages and replaces messages the server sent again (reactions, answers). */
function merge(current, incoming) {
  const by = new Map((current ?? []).map(m => [m.id, m]));
  for (const m of incoming) by.set(m.id, m);
  return [...by.values()].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export default function ChatScreen({ route, navigation }) {
  const { id } = route.params ?? {};
  // Opened from a notification, only the id is known: the rest comes from the chat list.
  const [meta, setMeta] = useState(route.params ?? {});
  const { title, type, otherUserId } = meta;
  const [mutedUntil, setMutedUntil] = useState(null);
  useEffect(() => {
    if (meta.title && meta.type) return;
    fetchConversations().then(list => {
      const c = list.find(x => x.id === id);
      if (c) setMeta({ id, title: c.display_name, type: c.type, otherUserId: c.other_user_id, myRole: c.my_role });
    }).catch(() => {});
  }, [id]);
  const [me, setMe] = useState(null);
  const [messages, setMessages] = useState(null);
  const [more, setMore] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [members, setMembers] = useState({});
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const [held, setHeld] = useState(null);
  const [viewer, setViewer] = useState(null);
  const [sheet, setSheet] = useState(null); // attach | spot | plan | poll
  const lastSeen = useRef(null);

  useEffect(() => { getUser().then(u => setMe(u?.id ?? null)).catch(() => {}); }, []);
  const loadMeta = useCallback(() => {
    fetchConversationMembers(id).then(list => {
      const map = {};
      for (const m of list) map[m.user_id] = m.profiles?.display_name || m.profiles?.username || t('common.angler');
      setMembers(map);
    }).catch(() => {});
    fetchChatSettings(id).then(st => setMutedUntil(st.muted_until ?? null)).catch(() => {});
  }, [id]);
  useFocusEffect(useCallback(() => { loadMeta(); }, [loadMeta]));

  const load = useCallback(async () => {
    try {
      const list = await fetchMessages(id);
      setMessages(m => merge(m, list));
      setError(null);
      const newest = list[list.length - 1]?.created_at ?? null;
      if (newest && newest !== lastSeen.current) { lastSeen.current = newest; markConversationRead(id); }
      if (list.length < 100) setMore(false);
    } catch (e) {
      setError(e.message);
      setMessages(m => m ?? []);
    }
  }, [id]);

  useFocusEffect(useCallback(() => {
    load();
    markConversationRead(id);
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load, id]));

  const loadOlder = async () => {
    if (!more || loadingOlder || !messages?.length) return;
    setLoadingOlder(true);
    try {
      const page = await fetchOlderMessages(id, messages[0].created_at);
      setMessages(m => merge(m, page.messages ?? []));
      setMore(Boolean(page.more));
    } catch { /* tried again on the next scroll */ }
    setLoadingOlder(false);
  };

  const nameOf = (uid) => (uid === me ? t('chat2.you') : members[uid] ?? t('common.angler'));

  const post = async (content) => {
    setSending(true);
    try {
      const msg = await sendMessage(id, content, replyTo?.id);
      setReplyTo(null);
      if (msg) setMessages(m => merge(m, [msg]));
      return true;
    } catch (e) {
      Alert.alert(t('chat.not_sent'), e.message);
      return false;
    } finally { setSending(false); }
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    if (await post(body)) setText('');
  };

  // ── Attachments ────────────────────────────────────────────
  const sendPhoto = async (fromCamera) => {
    const perm = fromCamera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert(t('chat2.photo_permission')); return; }
    const opts = { mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.85, exif: false };
    const res = fromCamera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets?.[0]?.uri) return;
    setSending(true);
    try {
      const path = await uploadChatPhoto(id, res.assets[0].uri);
      const caption = text.trim();
      if (await post({ kind: 'photo', body: caption || undefined, attachment: { path } })) setText('');
    } catch (e) {
      Alert.alert(t('chat.not_sent'), e.message);
    } finally { setSending(false); }
  };

  const sendLocation = () => Alert.alert(t('chat2.location_confirm_title'), t('chat2.location_confirm'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('chat2.location_send'), onPress: async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') { Alert.alert(t('chat2.location_permission')); return; }
      setSending(true);
      try {
        const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        await post({ kind: 'location', attachment: { lat: p.coords.latitude, lon: p.coords.longitude } });
      } catch (e) { Alert.alert(t('chat.not_sent'), e.message); }
      finally { setSending(false); }
    } },
  ]);

  const onAttach = (k) => {
    setSheet(k === 'spot' || k === 'plan' || k === 'poll' ? k : null);
    // Let the sheet close before the system picker or question opens.
    if (k === 'photo' || k === 'camera') setTimeout(() => sendPhoto(k === 'camera'), 350);
    if (k === 'location') setTimeout(sendLocation, 350);
  };

  const openSpot = async (a) => {
    if (!a) return;
    const spot = a.slug ? await findSpotByKey(a.slug).catch(() => null) : null;
    if (spot) navigation.navigate('Spots', { screen: 'SpotDetail', params: { spot } });
    else openInMaps(a.lat, a.lon, a.name ?? '');
  };

  const answer = async (msg, choice) => {
    try {
      const responses = await respondToMessage(id, msg.id, choice);
      setMessages(m => m.map(x => (x.id === msg.id ? { ...x, responses } : x)));
    } catch (e) { Alert.alert(t('chat.failed'), e.message); }
  };

  const react = async (msg, emoji) => {
    setHeld(null);
    try {
      const reactions = await reactToMessage(id, msg.id, emoji);
      setMessages(m => m.map(x => (x.id === msg.id ? { ...x, reactions } : x)));
    } catch (e) { Alert.alert(t('chat.failed'), e.message); }
  };

  // ── Safety ─────────────────────────────────────────────────
  const report = (msg) => Alert.alert(t('report.title'), t('report.why'), [
    ...REPORT_REASONS.map(r => ({
      text: t(r.key),
      onPress: async () => {
        try {
          const res = await reportContent('message', msg.id, r.category);
          Alert.alert(t('report.thanks_title'), res.already ? t('report.already') : t('report.will_review'));
        } catch (err) { Alert.alert(t('report.not_sent'), err.message); }
      },
    })),
    { text: t('common.cancel'), style: 'cancel' },
  ]);

  const block = (userId, who) => Alert.alert(t('block.confirm_title', { name: who }), t('block.confirm_body'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('block.block'), style: 'destructive', onPress: async () => {
      try { await blockUser(userId); navigation.goBack(); } catch (err) { Alert.alert(t('block.failed'), err.message); }
    } },
  ]);

  const removeMine = (msg) => Alert.alert(t('chat.delete_message'), t('chat2.delete_confirm'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('chat.delete_message'), style: 'destructive', onPress: async () => {
      try { await deleteMessage(id, msg.id); load(); } catch (e) { Alert.alert(t('chat.failed'), e.message); }
    } },
  ]);

  const muted = Boolean(mutedUntil && mutedUntil > new Date().toISOString());
  const setMute = (hours) => muteChat(id, hours).then(r => setMutedUntil(r.muted_until)).catch(e => Alert.alert(t('chat.failed'), e.message));
  const mute = () => Alert.alert(t('chat2.mute_title'), t('chat2.mute_text'), [
    { text: t('chat2.mute_8h'), onPress: () => setMute(8) },
    { text: t('chat2.mute_week'), onPress: () => setMute(168) },
    { text: t('chat2.mute_always'), onPress: () => setMute(-1) },
    { text: t('common.cancel'), style: 'cancel' },
  ]);

  const menu = () => Alert.alert(title ?? t('chat.title'), undefined, [
    ...(type === 'group' ? [{ text: t('chat2.group_info'), onPress: () => navigation.navigate('GroupInfo', { id, title }) }] : []),
    muted ? { text: t('chat2.unmute'), onPress: () => setMute(0) } : { text: t('chat2.mute'), onPress: mute },
    ...(type === 'dm' && otherUserId ? [{ text: t('block.named', { name: title }), style: 'destructive', onPress: () => block(otherUserId, title) }] : []),
    { text: type === 'group' ? t('chat.leave_group') : t('chat.delete_chat'), style: 'destructive', onPress: () => Alert.alert(t('chat.leave_confirm'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('chat.leave_yes'), style: 'destructive', onPress: async () => {
        try { await leaveConversation(id); navigation.goBack(); } catch (e) { Alert.alert(t('chat.failed'), e.message); }
      } },
    ]) },
    { text: t('common.cancel'), style: 'cancel' },
  ]);

  // ── Messages ───────────────────────────────────────────────
  const renderBody = (item, onAccent) => {
    const a = item.attachment ?? null;
    switch (item.kind) {
      case 'photo': return <PhotoCard url={item.photo_url} caption={item.body} mine={onAccent} onOpen={setViewer} />;
      case 'spot':
      case 'location': return <PlaceCard kind={item.kind} a={a} onOpen={() => (item.kind === 'spot' ? openSpot(a) : a && openInMaps(a.lat, a.lon, a.label ?? ''))} onDirections={() => a && directionsTo(a.lat, a.lon)} />;
      case 'plan': return <PlanCard a={a} responses={item.responses} onAnswer={c => answer(item, c)} onOpenSpot={() => openSpot(a?.spot)} />;
      case 'poll': return <PollCard a={a} responses={item.responses} onAnswer={c => answer(item, c)} />;
      default: return <Text style={[s.body, onAccent && s.bodyMine]}>{item.body}</Text>;
    }
  };

  const renderItem = ({ item, index }) => {
    const mine = item.sender_id === me;
    const prev = messages[index - 1];
    const showName = type === 'group' && !mine && prev?.sender_id !== item.sender_id;
    const hidden = !item.body && (item.kind ?? 'text') === 'text';
    // Cards sit on the dark bubble so they read the same for everyone.
    const card = !hidden && (item.kind ?? 'text') !== 'text' && item.kind !== 'photo';
    const onAccent = mine && !card;
    const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(item.created_at).toDateString();
    return (
      <View>
        {newDay && <Text style={s.day}>{new Date(item.created_at).toDateString() === new Date().toDateString() ? t('chat2.today') : timeLabel(item.created_at)}</Text>}
        <TouchableOpacity activeOpacity={0.9} onLongPress={() => !hidden && setHeld(item)} delayLongPress={300}
          style={[s.bubbleRow, mine ? s.rowMine : s.rowTheirs]}>
          <View style={[s.bubble, onAccent ? s.bubbleMine : s.bubbleTheirs, card && mine && s.cardMine]}>
            {showName && <Text style={s.sender}>{members[item.sender_id] ?? t('common.angler')}</Text>}
            {item.reply && <ReplyQuote reply={item.reply} name={nameOf(item.reply.sender_id)} mine={onAccent} />}
            {hidden
              ? <Text style={[s.body, onAccent && s.bodyMine, s.bodyHidden]}>{item.deleted_at ? t('chat.deleted') : t('chat.removed')}</Text>
              : renderBody(item, onAccent)}
            <Text style={[s.time, onAccent && { color: C.bg + 'aa' }]}>{clock(item.created_at)}{item.edited_at ? ` · ${t('chat.edited')}` : ''}</Text>
          </View>
        </TouchableOpacity>
        <Reactions list={item.reactions} mine={mine} onToggle={e => react(item, e)} />
      </View>
    );
  };

  const heldMine = held?.sender_id === me;
  const heldWho = held ? (members[held.sender_id] ?? t('block.this_member')) : '';

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn} accessibilityRole="button" accessibilityLabel={t('common.go_back')}>
          <Ionicons name={dirIcon('arrow-back')} size={20} color={C.text} />
        </TouchableOpacity>
        <TouchableOpacity style={{ flex: 1, marginLeft: 12 }} disabled={type !== 'group'} onPress={() => navigation.navigate('GroupInfo', { id, title })} accessibilityRole="button">
          <Text style={s.title} numberOfLines={1}>{title ?? t('chat.title')}{muted ? '  🔕' : ''}</Text>
          <Text style={s.subtitle}>{type === 'group' ? t('chat2.members_tap', { n: Object.keys(members).length }) : t('chat.direct')}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={menu} style={s.backBtn} accessibilityRole="button" accessibilityLabel={t('chat.menu')}>
          <Ionicons name="ellipsis-horizontal" size={20} color={C.text} />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={0}>
        {messages == null ? (
          <View style={s.center}><ActivityIndicator color={C.accent} /></View>
        ) : (
          <FlatList
            data={[...messages].reverse()}
            inverted
            keyExtractor={m => m.id}
            renderItem={({ item, index }) => renderItem({ item, index: messages.length - 1 - index })}
            contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 10 }}
            onEndReached={loadOlder}
            onEndReachedThreshold={0.3}
            ListFooterComponent={<>{loadingOlder ? <ActivityIndicator color={C.accent} style={{ margin: 10 }} /> : null}{error ? <Text style={s.error}>{error}</Text> : null}</>}
            ListEmptyComponent={<Text style={s.empty}>{t('chat.say_hello')}</Text>}
          />
        )}
        {replyTo && (
          <View style={s.replyBar}>
            <ReplyQuote reply={{ ...replyTo, deleted: false }} name={nameOf(replyTo.sender_id)} onClose={() => setReplyTo(null)} />
          </View>
        )}
        <View style={s.composer}>
          <TouchableOpacity style={s.attachBtn} onPress={() => setSheet('attach')} disabled={sending} accessibilityRole="button" accessibilityLabel={t('chat2.share')}>
            <Ionicons name="add" size={24} color={C.accent} />
          </TouchableOpacity>
          <TextInput
            style={s.input}
            value={text}
            onChangeText={setText}
            placeholder={t('chat.placeholder')}
            placeholderTextColor={C.dim}
            multiline
            maxLength={4000}
          />
          <TouchableOpacity style={[s.sendBtn, (!text.trim() || sending) && { opacity: 0.5 }]} onPress={send} disabled={!text.trim() || sending} accessibilityRole="button" accessibilityLabel={t('chat.send')}>
            {sending ? <ActivityIndicator color={C.bg} size="small" /> : <Ionicons name={dirIcon('send')} size={18} color={C.bg} />}
          </TouchableOpacity>
        </View>
        <Text style={s.note}>{t('chat2.hold_note')}</Text>
      </KeyboardAvoidingView>

      {/* Hold menu: reactions and actions */}
      <Modal visible={!!held} transparent animationType="fade" onRequestClose={() => setHeld(null)}>
        <TouchableOpacity style={s.holdBackdrop} activeOpacity={1} onPress={() => setHeld(null)}>
          <View style={s.holdBox}>
            <View style={s.emojiRow}>
              {EMOJI.map(e => (
                <TouchableOpacity key={e} onPress={() => react(held, e)} style={s.emojiBtn} accessibilityRole="button" accessibilityLabel={e}><Text style={{ fontSize: 26 }}>{e}</Text></TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity style={s.holdItem} onPress={() => { setReplyTo(held); setHeld(null); }}>
              <Ionicons name="arrow-undo" size={18} color={C.text} /><Text style={s.holdText}>{t('chat2.reply')}</Text>
            </TouchableOpacity>
            {heldMine ? (
              <TouchableOpacity style={s.holdItem} onPress={() => { const m = held; setHeld(null); removeMine(m); }}>
                <Ionicons name="trash-outline" size={18} color={C.red} /><Text style={[s.holdText, { color: C.red }]}>{t('chat.delete_message')}</Text>
              </TouchableOpacity>
            ) : (
              <>
                <TouchableOpacity style={s.holdItem} onPress={() => { const m = held; setHeld(null); report(m); }}>
                  <Ionicons name="flag-outline" size={18} color={C.amber} /><Text style={s.holdText}>{t('chat.report_message')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.holdItem} onPress={() => { const m = held; setHeld(null); block(m.sender_id, heldWho); }}>
                  <Ionicons name="ban-outline" size={18} color={C.red} /><Text style={[s.holdText, { color: C.red }]}>{t('block.named', { name: heldWho })}</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Full-screen photo */}
      <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <TouchableOpacity style={s.viewer} activeOpacity={1} onPress={() => setViewer(null)} accessibilityRole="button" accessibilityLabel={t('common.go_back')}>
          {viewer ? <Image source={{ uri: viewer }} style={{ width: '100%', height: '80%' }} resizeMode="contain" /> : null}
        </TouchableOpacity>
      </Modal>

      <AttachSheet visible={sheet === 'attach'} onClose={() => setSheet(null)} onPick={onAttach} />
      <SpotSheet visible={sheet === 'spot'} onClose={() => setSheet(null)} onPick={async a => { setSheet(null); await post({ kind: 'spot', attachment: a }); }} />
      <PlanSheet visible={sheet === 'plan'} onClose={() => setSheet(null)} onSend={async a => { if (await post({ kind: 'plan', attachment: a })) setSheet(null); }} />
      <PollSheet visible={sheet === 'poll'} onClose={() => setSheet(null)} onSend={async a => { if (await post({ kind: 'poll', attachment: a })) setSheet(null); }} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border },
  backBtn: { width: 38, height: 38, borderRadius: 10, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontSize: 17, fontWeight: '900' },
  subtitle: { color: C.sub, fontSize: 12, marginTop: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: { color: C.sub, textAlign: 'center', marginTop: 40, transform: [{ scaleY: -1 }] },
  error: { color: C.red, textAlign: 'center', marginVertical: 8 },
  day: { alignSelf: 'center', color: C.sub, fontSize: 11, fontWeight: '700', backgroundColor: C.card, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 3, marginVertical: 8, overflow: 'hidden' },
  bubbleRow: { flexDirection: 'row', marginVertical: 3 },
  rowMine: { justifyContent: 'flex-end' },
  rowTheirs: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '82%', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
  bubbleMine: { backgroundColor: C.accent, borderBottomRightRadius: 4 },
  bubbleTheirs: { backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderBottomLeftRadius: 4 },
  cardMine: { borderColor: C.accent + '88', borderBottomLeftRadius: 16, borderBottomRightRadius: 4 },
  sender: { color: C.amber, fontSize: 12, fontWeight: '800', marginBottom: 2 },
  body: { color: C.text, fontSize: 15, lineHeight: 21 },
  bodyMine: { color: C.bg },
  bodyHidden: { fontStyle: 'italic', opacity: 0.7 },
  time: { color: C.sub, fontSize: 10, marginTop: 3, alignSelf: 'flex-end' },
  replyBar: { paddingHorizontal: 12, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.border },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.border },
  attachBtn: { width: 42, height: 42, borderRadius: 21, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, maxHeight: 120, backgroundColor: C.card, color: C.text, borderRadius: 18, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, fontSize: 15 },
  sendBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  note: { color: C.dim, fontSize: 10, textAlign: 'center', paddingVertical: 6 },
  holdBackdrop: { flex: 1, backgroundColor: '#000a', justifyContent: 'center', padding: 24 },
  holdBox: { backgroundColor: C.surface, borderRadius: 18, borderWidth: 1, borderColor: C.border, padding: 12 },
  emojiRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: C.border },
  emojiBtn: { padding: 4 },
  holdItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 6 },
  holdText: { color: C.text, fontSize: 15, fontWeight: '700' },
  viewer: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
});
