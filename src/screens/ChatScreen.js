/**
 * One chat, direct or group. New messages are fetched every few seconds
 * while the chat is open. Hold a message to report it (or delete your own);
 * the menu blocks a member, adds people to a group, or leaves the chat.
 */
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet, Alert,
  KeyboardAvoidingView, Platform, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { getUser } from '../services/auth';
import {
  fetchMessages, sendMessage, deleteMessage, markConversationRead, fetchConversationMembers,
  leaveConversation, addGroupMembers, reportContent, blockUser, fetchConversations,
} from '../services/api';
import { t, dirIcon } from '../i18n';
import { chatC as C, timeLabel } from './chatShared';

const POLL_MS = 4000;
const REPORT_REASONS = [
  { key: 'report.reason_spam', category: 'spam' },
  { key: 'report.reason_abuse', category: 'abuse' },
  { key: 'report.reason_other', category: 'other' },
];

export default function ChatScreen({ route, navigation }) {
  const { id } = route.params ?? {};
  // Opened from a notification, only the id is known: the rest comes from the chat list.
  const [meta, setMeta] = useState(route.params ?? {});
  const { title, type, otherUserId, myRole } = meta;
  useEffect(() => {
    if (meta.title && meta.type) return;
    fetchConversations().then(list => {
      const c = list.find(x => x.id === id);
      if (c) setMeta({ id, title: c.display_name, type: c.type, otherUserId: c.other_user_id, myRole: c.my_role });
    }).catch(() => {});
  }, [id]);
  const [me, setMe] = useState(null);
  const [messages, setMessages] = useState(null);
  const [members, setMembers] = useState({});
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const lastSeen = useRef(null);

  useEffect(() => { getUser().then(u => setMe(u?.id ?? null)).catch(() => {}); }, []);
  useEffect(() => {
    fetchConversationMembers(id).then(list => {
      const map = {};
      for (const m of list) map[m.user_id] = m.profiles?.display_name || m.profiles?.username || t('common.angler');
      setMembers(map);
    }).catch(() => {});
  }, [id]);

  const load = useCallback(async () => {
    try {
      const list = await fetchMessages(id);
      setMessages(list);
      setError(null);
      const newest = list[list.length - 1]?.created_at ?? null;
      if (newest && newest !== lastSeen.current) { lastSeen.current = newest; markConversationRead(id); }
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

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const msg = await sendMessage(id, body);
      setText('');
      if (msg) setMessages(m => [...(m ?? []), msg]);
    } catch (e) {
      Alert.alert(t('chat.not_sent'), e.message);
    } finally {
      setSending(false);
    }
  };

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

  const onHold = (msg) => {
    const mine = msg.sender_id === me;
    const who = members[msg.sender_id] ?? t('block.this_member');
    Alert.alert(t('chat.message_menu'), undefined, [
      ...(mine
        ? [{ text: t('chat.delete_message'), style: 'destructive', onPress: async () => {
            try { await deleteMessage(id, msg.id); load(); } catch (e) { Alert.alert(t('chat.failed'), e.message); }
          } }]
        : [
            { text: t('chat.report_message'), onPress: () => report(msg) },
            { text: t('block.named', { name: who }), style: 'destructive', onPress: () => block(msg.sender_id, who) },
          ]),
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  };

  const addPeople = () => {
    if (Platform.OS !== 'ios') { navigation.navigate('NewChat', { addTo: id, title }); return; }
    Alert.prompt(t('chat.add_people'), t('chat.add_people_hint'), async (v) => {
      const names = (v ?? '').split(/[,\s]+/).map(x => x.replace(/^@/, '').trim()).filter(Boolean);
      if (!names.length) return;
      try { await addGroupMembers(id, names); Alert.alert(t('chat.added')); } catch (e) { Alert.alert(t('chat.failed'), e.message); }
    });
  };

  const menu = () => Alert.alert(title ?? t('chat.title'), undefined, [
    ...(type === 'group' ? [{ text: t('chat.members', { n: Object.keys(members).length }), onPress: () => Alert.alert(t('chat.members', { n: Object.keys(members).length }), Object.values(members).join('\n')) }] : []),
    ...(type === 'group' && (myRole === 'admin' || myRole === 'owner') ? [{ text: t('chat.add_people'), onPress: addPeople }] : []),
    ...(type === 'dm' && otherUserId ? [{ text: t('block.named', { name: title }), style: 'destructive', onPress: () => block(otherUserId, title) }] : []),
    { text: type === 'group' ? t('chat.leave_group') : t('chat.delete_chat'), style: 'destructive', onPress: () => Alert.alert(t('chat.leave_confirm'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('chat.leave_yes'), style: 'destructive', onPress: async () => {
        try { await leaveConversation(id); navigation.goBack(); } catch (e) { Alert.alert(t('chat.failed'), e.message); }
      } },
    ]) },
    { text: t('common.cancel'), style: 'cancel' },
  ]);

  const renderItem = ({ item, index }) => {
    const mine = item.sender_id === me;
    const prev = messages[index - 1];
    const showName = type === 'group' && !mine && prev?.sender_id !== item.sender_id;
    const hidden = !item.body;
    return (
      <TouchableOpacity activeOpacity={0.9} onLongPress={() => !hidden && onHold(item)} delayLongPress={350}
        style={[s.bubbleRow, mine ? s.rowMine : s.rowTheirs]}>
        <View style={[s.bubble, mine ? s.bubbleMine : s.bubbleTheirs]}>
          {showName && <Text style={s.sender}>{members[item.sender_id] ?? t('common.angler')}</Text>}
          <Text style={[s.body, mine && s.bodyMine, hidden && s.bodyHidden]}>
            {hidden ? (item.deleted_at ? t('chat.deleted') : t('chat.removed')) : item.body}
          </Text>
          <Text style={[s.time, mine && { color: C.bg + 'aa' }]}>{timeLabel(item.created_at)}{item.edited_at ? ` · ${t('chat.edited')}` : ''}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn} accessibilityRole="button" accessibilityLabel={t('common.go_back')}>
          <Ionicons name={dirIcon('arrow-back')} size={20} color={C.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={s.title} numberOfLines={1}>{title ?? t('chat.title')}</Text>
          <Text style={s.subtitle}>{type === 'group' ? t('chat.members', { n: Object.keys(members).length }) : t('chat.direct')}</Text>
        </View>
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
            ListFooterComponent={error ? <Text style={s.error}>{error}</Text> : null}
            ListEmptyComponent={<Text style={s.empty}>{t('chat.say_hello')}</Text>}
          />
        )}
        <View style={s.composer}>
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
        <Text style={s.note}>{t('chat.hold_note')}</Text>
      </KeyboardAvoidingView>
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
  bubbleRow: { flexDirection: 'row', marginVertical: 3 },
  rowMine: { justifyContent: 'flex-end' },
  rowTheirs: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '80%', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
  bubbleMine: { backgroundColor: C.accent, borderBottomRightRadius: 4 },
  bubbleTheirs: { backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderBottomLeftRadius: 4 },
  sender: { color: C.amber, fontSize: 12, fontWeight: '800', marginBottom: 2 },
  body: { color: C.text, fontSize: 15, lineHeight: 21 },
  bodyMine: { color: C.bg },
  bodyHidden: { fontStyle: 'italic', opacity: 0.7 },
  time: { color: C.sub, fontSize: 10, marginTop: 3, alignSelf: 'flex-end' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.border },
  input: { flex: 1, maxHeight: 120, backgroundColor: C.card, color: C.text, borderRadius: 18, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, fontSize: 15 },
  sendBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  note: { color: C.dim, fontSize: 10, textAlign: 'center', paddingVertical: 6 },
});
