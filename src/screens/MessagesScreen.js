/**
 * The angler's chats: direct messages and group chats, the same ones as on
 * uaeangler.com. Refreshes when shown and every 20 seconds while open.
 * Connection requests waiting for an answer are shown at the top.
 */
import React, { useState, useCallback, useRef } from 'react';
import { View, Text, TouchableOpacity, FlatList, StyleSheet, RefreshControl, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { isLoggedIn } from '../services/auth';
import { fetchConversations, fetchConnections, answerConnection } from '../services/api';
import { t, dirIcon } from '../i18n';
import { chatC as C, timeLabel } from './chatShared';
import { previewText } from './chatCards';

/** "You: …", "Ali: …" in groups, or just the text. */
function preview(item) {
  const m = item.last_message;
  if (!m) return item.type === 'group' ? t('chat.group') : t('chat.direct');
  const line = previewText(m.kind, m.text);
  if (m.mine) return `${t('chat2.you')}: ${line}`;
  return item.type === 'group' && m.sender ? `${m.sender}: ${line}` : line;
}

export default function MessagesScreen({ navigation }) {
  const [list, setList] = useState(null);
  const [signedIn, setSignedIn] = useState(true);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [requests, setRequests] = useState([]);
  const [answering, setAnswering] = useState(null);
  const timer = useRef(null);

  const load = useCallback(async () => {
    const ok = await isLoggedIn().catch(() => false);
    setSignedIn(ok);
    if (!ok) { setList([]); return; }
    fetchConnections().then(c => setRequests(c.incoming ?? [])).catch(() => {});
    try { setList(await fetchConversations()); setError(null); }
    catch (e) { setError(e.message); setList(l => l ?? []); }
  }, []);

  useFocusEffect(useCallback(() => {
    load();
    timer.current = setInterval(load, 20000);
    return () => clearInterval(timer.current);
  }, [load]));

  const answer = async (r, action) => {
    setAnswering(r.id);
    try {
      await answerConnection(r.id, action);
      setRequests(rs => rs.filter(x => x.id !== r.id));
      if (action === 'accept') Alert.alert(t('conn.now_connected'), t('conn.can_chat', { name: r.user.display_name || `@${r.user.username}` }));
    } catch (e) { Alert.alert(t('chat.failed'), e.message); }
    setAnswering(null);
  };

  const requestsBox = requests.length > 0 && (
    <View style={s.reqBox}>
      <Text style={s.reqTitle}>{t('conn.requests')} ({requests.length})</Text>
      {requests.map(r => (
        <View key={r.id} style={s.reqRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.name} numberOfLines={1}>{r.user.display_name || `@${r.user.username}`}</Text>
            <Text style={s.sub} numberOfLines={2}>{r.note || t('conn.wants')}</Text>
          </View>
          <TouchableOpacity style={s.accept} onPress={() => answer(r, 'accept')} disabled={answering === r.id} accessibilityRole="button">
            {answering === r.id ? <ActivityIndicator size="small" color={C.bg} /> : <Text style={s.acceptText}>{t('conn.accept')}</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={s.decline} onPress={() => answer(r, 'decline')} disabled={answering === r.id} accessibilityRole="button" accessibilityLabel={t('conn.decline')}>
            <Ionicons name="close" size={18} color={C.sub} />
          </TouchableOpacity>
        </View>
      ))}
      <Text style={s.reqNote}>{t('conn.decline_private')}</Text>
    </View>
  );

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn} accessibilityRole="button" accessibilityLabel={t('common.go_back')}>
          <Ionicons name={dirIcon('arrow-back')} size={20} color={C.text} />
        </TouchableOpacity>
        <Text style={s.title}>{t('chat.title')}</Text>
        {signedIn && (
          <TouchableOpacity style={[s.newBtn, { marginRight: 8 }]} onPress={() => navigation.navigate('DiscoverGroups')} accessibilityRole="button" accessibilityLabel={t('chat2.find_groups')}>
            <Ionicons name="compass-outline" size={16} color={C.accent} />
          </TouchableOpacity>
        )}
        {signedIn && (
          <TouchableOpacity style={s.newBtn} onPress={() => navigation.navigate('NewChat')} accessibilityRole="button">
            <Ionicons name="create-outline" size={16} color={C.accent} />
            <Text style={s.newText}>{t('chat.new')}</Text>
          </TouchableOpacity>
        )}
      </View>

      {!signedIn ? (
        <View style={s.center}>
          <Ionicons name="chatbubbles-outline" size={48} color={C.sub} />
          <Text style={s.emptyTitle}>{t('chat.sign_in_title')}</Text>
          <Text style={s.emptyText}>{t('chat.sign_in_text')}</Text>
        </View>
      ) : list == null ? (
        <View style={s.center}><ActivityIndicator color={C.accent} /></View>
      ) : (
        <FlatList
          data={list}
          keyExtractor={c => c.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.accent} />}
          ListHeaderComponent={<>{error ? <Text style={s.error}>{error}</Text> : null}{requestsBox}</>}
          ListEmptyComponent={
            <View style={s.center}>
              <Ionicons name="chatbubbles-outline" size={48} color={C.sub} />
              <Text style={s.emptyTitle}>{t('chat.none_title')}</Text>
              <Text style={s.emptyText}>{t('chat.none_text')}</Text>
              <TouchableOpacity style={s.primary} onPress={() => navigation.navigate('NewChat')}>
                <Text style={s.primaryText}>{t('chat.start_first')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.secondary} onPress={() => navigation.navigate('DiscoverGroups')}>
                <Text style={s.secondaryText}>{t('chat2.find_groups')}</Text>
              </TouchableOpacity>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity style={s.row} onPress={() => navigation.navigate('Chat', { id: item.id, title: item.display_name, type: item.type, otherUserId: item.other_user_id, myRole: item.my_role })} activeOpacity={0.85}>
              <View style={[s.avatar, item.type === 'group' && s.avatarGroup]}>
                <Ionicons name={item.type === 'group' ? 'people' : 'person'} size={20} color={item.type === 'group' ? C.amber : C.accent} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={[s.name, item.unread && s.nameUnread]} numberOfLines={1}>{item.display_name}{item.muted ? '  🔕' : ''}</Text>
                <Text style={[s.sub, item.unread && s.subUnread]} numberOfLines={1}>{preview(item)}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={s.time}>{timeLabel(item.last_message_at)}</Text>
                {item.unread && <View style={[s.dot, item.muted && { backgroundColor: C.sub }]} />}
              </View>
            </TouchableOpacity>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  backBtn: { width: 38, height: 38, borderRadius: 10, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: C.text, fontSize: 20, fontWeight: '900', marginLeft: 12 },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: C.accent + '66', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  newText: { color: C.accent, fontWeight: '800', fontSize: 13 },
  center: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingTop: 80 },
  emptyTitle: { color: C.text, fontSize: 17, fontWeight: '800', marginTop: 14, textAlign: 'center' },
  emptyText: { color: C.sub, fontSize: 13, lineHeight: 19, marginTop: 6, textAlign: 'center' },
  primary: { backgroundColor: C.accent, borderRadius: 12, paddingHorizontal: 20, paddingVertical: 12, marginTop: 18 },
  primaryText: { color: C.bg, fontWeight: '900', fontSize: 14 },
  secondary: { borderRadius: 12, borderWidth: 1, borderColor: C.accent + '66', paddingHorizontal: 20, paddingVertical: 11, marginTop: 10 },
  secondaryText: { color: C.accent, fontWeight: '800', fontSize: 14 },
  subUnread: { color: C.text },
  error: { color: C.red, textAlign: 'center', margin: 12 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.card, borderWidth: 1, borderColor: C.accent + '55', alignItems: 'center', justifyContent: 'center' },
  avatarGroup: { borderColor: C.amber + '66' },
  name: { color: C.text, fontSize: 15, fontWeight: '600' },
  nameUnread: { fontWeight: '900' },
  sub: { color: C.sub, fontSize: 12, marginTop: 2 },
  time: { color: C.sub, fontSize: 11 },
  reqBox: { margin: 12, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: C.accent + '55', backgroundColor: C.accent + '10' },
  reqTitle: { color: C.accent, fontWeight: '900', fontSize: 13, marginBottom: 6 },
  reqRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.border },
  accept: { backgroundColor: C.accent, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8, minWidth: 74, alignItems: 'center' },
  acceptText: { color: C.bg, fontWeight: '900', fontSize: 13 },
  decline: { width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  reqNote: { color: C.sub, fontSize: 11, marginTop: 6 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.accent, marginTop: 6 },
});
