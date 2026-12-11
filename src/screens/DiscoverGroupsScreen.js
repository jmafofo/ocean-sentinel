/**
 * Find groups: public fishing groups, by emirate, that anyone can join, and
 * a box to join a private group with an invite link someone shared.
 */
import React, { useState, useCallback } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, ScrollView, StyleSheet, Alert, ActivityIndicator, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { fetchPublicGroups, joinGroup } from '../services/api';
import { t, dirIcon } from '../i18n';
import { chatC as C, timeLabel } from './chatShared';
import { GROUP_EMIRATES, emirateName } from './groupShared';

export default function DiscoverGroupsScreen({ navigation }) {
  const [emirate, setEmirate] = useState(null);
  const [groups, setGroups] = useState(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try { setGroups(await fetchPublicGroups(emirate)); } catch { setGroups(g => g ?? []); }
  }, [emirate]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const open = (g) => navigation.replace('Chat', { id: g.id, title: g.name, type: 'group' });
  const join = async (args, key) => {
    setBusy(key);
    try { const g = await joinGroup(args); setCode(''); open(g); }
    catch (e) { Alert.alert(t('chat2.join_failed'), e.message); }
    setBusy(null);
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn} accessibilityRole="button" accessibilityLabel={t('common.go_back')}>
          <Ionicons name={dirIcon('arrow-back')} size={20} color={C.text} />
        </TouchableOpacity>
        <Text style={s.title}>{t('chat2.find_groups')}</Text>
      </View>

      <View style={s.codeRow}>
        <TextInput style={s.codeInput} value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} placeholder={t('chat2.invite_paste')} placeholderTextColor={C.dim} />
        <TouchableOpacity style={[s.joinBtn, !code.trim() && { opacity: 0.5 }]} disabled={!code.trim() || busy === 'code'} onPress={() => join({ code: code.trim() }, 'code')}>
          {busy === 'code' ? <ActivityIndicator size="small" color={C.bg} /> : <Text style={s.joinText}>{t('chat2.join')}</Text>}
        </TouchableOpacity>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 16, paddingVertical: 10 }}>
        <TouchableOpacity style={[s.chip, !emirate && s.chipOn]} onPress={() => setEmirate(null)}><Text style={[s.chipText, !emirate && s.chipTextOn]}>{t('common.all')}</Text></TouchableOpacity>
        {GROUP_EMIRATES.map(e => (
          <TouchableOpacity key={e} style={[s.chip, emirate === e && s.chipOn]} onPress={() => setEmirate(e)}><Text style={[s.chipText, emirate === e && s.chipTextOn]}>{emirateName(e)}</Text></TouchableOpacity>
        ))}
      </ScrollView>

      {groups == null ? <ActivityIndicator color={C.accent} style={{ marginTop: 40 }} /> : (
        <FlatList
          data={groups}
          keyExtractor={g => g.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={C.accent} />}
          ListEmptyComponent={<View style={s.empty}><Ionicons name="people-outline" size={44} color={C.sub} /><Text style={s.emptyText}>{t('chat2.no_public')}</Text></View>}
          renderItem={({ item }) => (
            <View style={s.row}>
              <View style={s.avatar}><Ionicons name="people" size={20} color={C.amber} /></View>
              <View style={{ flex: 1 }}>
                <Text style={s.name} numberOfLines={1}>{item.name}</Text>
                {item.description ? <Text style={s.desc} numberOfLines={2}>{item.description}</Text> : null}
                <Text style={s.meta}>{t('chat.members', { n: item.member_count })}{item.emirate ? ` · ${emirateName(item.emirate)}` : ''} · {timeLabel(item.last_message_at)}</Text>
              </View>
              {item.joined
                ? <TouchableOpacity style={s.ghostBtn} onPress={() => open(item)}><Text style={s.ghostText}>{t('chat2.open')}</Text></TouchableOpacity>
                : <TouchableOpacity style={s.joinBtn} onPress={() => join({ id: item.id }, item.id)} disabled={busy === item.id}>{busy === item.id ? <ActivityIndicator size="small" color={C.bg} /> : <Text style={s.joinText}>{t('chat2.join')}</Text>}</TouchableOpacity>}
            </View>
          )}
        />
      )}
      <Text style={s.footer}>{t('chat2.public_footer')}</Text>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  backBtn: { width: 38, height: 38, borderRadius: 10, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontSize: 20, fontWeight: '900', marginLeft: 12 },
  codeRow: { flexDirection: 'row', gap: 8, marginHorizontal: 16 },
  codeInput: { flex: 1, backgroundColor: C.card, borderRadius: 10, borderWidth: 1, borderColor: C.border, color: C.text, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  joinBtn: { backgroundColor: C.accent, borderRadius: 10, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', minWidth: 70, minHeight: 40 },
  joinText: { color: C.bg, fontWeight: '900' },
  ghostBtn: { borderRadius: 10, borderWidth: 1, borderColor: C.accent + '66', paddingHorizontal: 14, paddingVertical: 9 },
  ghostText: { color: C.accent, fontWeight: '800' },
  chip: { borderRadius: 14, borderWidth: 1, borderColor: C.border, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: C.card },
  chipOn: { backgroundColor: C.accent, borderColor: C.accent },
  chipText: { color: C.text, fontSize: 13, fontWeight: '700' },
  chipTextOn: { color: C.bg },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.card, borderWidth: 1, borderColor: C.amber + '66', alignItems: 'center', justifyContent: 'center' },
  name: { color: C.text, fontSize: 15, fontWeight: '800' },
  desc: { color: C.sub, fontSize: 13, marginTop: 1 },
  meta: { color: C.dim, fontSize: 11, marginTop: 3 },
  empty: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 32, gap: 10 },
  emptyText: { color: C.sub, textAlign: 'center', lineHeight: 19 },
  footer: { color: C.dim, fontSize: 11, textAlign: 'center', padding: 10 },
});
