/**
 * The angler's chats: direct messages and group chats, the same ones as on
 * uaeangler.com. Refreshes when shown and every 20 seconds while open.
 */
import React, { useState, useCallback, useRef } from 'react';
import { View, Text, TouchableOpacity, FlatList, StyleSheet, RefreshControl, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { isLoggedIn } from '../services/auth';
import { fetchConversations } from '../services/api';
import { t, dirIcon } from '../i18n';
import { chatC as C, timeLabel } from './chatShared';

export default function MessagesScreen({ navigation }) {
  const [list, setList] = useState(null);
  const [signedIn, setSignedIn] = useState(true);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const timer = useRef(null);

  const load = useCallback(async () => {
    const ok = await isLoggedIn().catch(() => false);
    setSignedIn(ok);
    if (!ok) { setList([]); return; }
    try { setList(await fetchConversations()); setError(null); }
    catch (e) { setError(e.message); setList(l => l ?? []); }
  }, []);

  useFocusEffect(useCallback(() => {
    load();
    timer.current = setInterval(load, 20000);
    return () => clearInterval(timer.current);
  }, [load]));

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn} accessibilityRole="button" accessibilityLabel={t('common.go_back')}>
          <Ionicons name={dirIcon('arrow-back')} size={20} color={C.text} />
        </TouchableOpacity>
        <Text style={s.title}>{t('chat.title')}</Text>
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
          ListHeaderComponent={error ? <Text style={s.error}>{error}</Text> : null}
          ListEmptyComponent={
            <View style={s.center}>
              <Ionicons name="chatbubbles-outline" size={48} color={C.sub} />
              <Text style={s.emptyTitle}>{t('chat.none_title')}</Text>
              <Text style={s.emptyText}>{t('chat.none_text')}</Text>
              <TouchableOpacity style={s.primary} onPress={() => navigation.navigate('NewChat')}>
                <Text style={s.primaryText}>{t('chat.start_first')}</Text>
              </TouchableOpacity>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity style={s.row} onPress={() => navigation.navigate('Chat', { id: item.id, title: item.display_name, type: item.type, otherUserId: item.other_user_id, myRole: item.my_role })} activeOpacity={0.85}>
              <View style={[s.avatar, item.type === 'group' && s.avatarGroup]}>
                <Ionicons name={item.type === 'group' ? 'people' : 'person'} size={20} color={item.type === 'group' ? C.amber : C.accent} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={[s.name, item.unread && s.nameUnread]} numberOfLines={1}>{item.display_name}</Text>
                <Text style={s.sub}>{item.type === 'group' ? t('chat.group') : t('chat.direct')}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={s.time}>{timeLabel(item.last_message_at)}</Text>
                {item.unread && <View style={s.dot} />}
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
  error: { color: C.red, textAlign: 'center', margin: 12 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.card, borderWidth: 1, borderColor: C.accent + '55', alignItems: 'center', justifyContent: 'center' },
  avatarGroup: { borderColor: C.amber + '66' },
  name: { color: C.text, fontSize: 15, fontWeight: '600' },
  nameUnread: { fontWeight: '900' },
  sub: { color: C.sub, fontSize: 12, marginTop: 2 },
  time: { color: C.sub, fontSize: 11 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.accent, marginTop: 6 },
});
