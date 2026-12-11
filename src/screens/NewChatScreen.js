/**
 * Start a chat: find a member and message them, or pick several and start a
 * group chat with a name. With route param addTo, adds the chosen members to
 * that group instead.
 *
 * Anglers chat once both have accepted a connection, so each result shows
 * Message, Connect, Requested or Accept, and only connections can join a group.
 */
import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { searchMembers, openDirectChat, createGroupChat, addGroupMembers, answerConnection } from '../services/api';
import { getUser } from '../services/auth';
import { t, dirIcon } from '../i18n';
import { chatC as C, askToConnect } from './chatShared';

export default function NewChatScreen({ route, navigation }) {
  const addTo = route.params?.addTo ?? null;
  const [group, setGroup] = useState(!!addTo);
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState(null);
  const timer = useRef(null);

  useEffect(() => { getUser().then(u => setMe(u?.id ?? null)).catch(() => {}); }, []);

  useEffect(() => {
    clearTimeout(timer.current);
    if (q.trim().length < 2) { setResults([]); return; }
    timer.current = setTimeout(async () => {
      setSearching(true);
      try { setResults((await searchMembers(q)).filter(u => u.id !== me && u.username)); } catch { setResults([]); }
      setSearching(false);
    }, 350);
    return () => clearTimeout(timer.current);
  }, [q, me]);

  const label = u => u.display_name || u.username;

  const setConn = (id, connection) => setResults(rs => rs.map(r => (r.id === id ? { ...r, connection } : r)));

  const tap = async (u) => {
    const conn = u.connection ?? 'connected';
    if (group && conn !== 'connected' && !picked.some(x => x.id === u.id)) {
      Alert.alert(t('conn.group_only_title'), t('conn.group_only', { name: label(u) }));
      return;
    }
    if (!group && conn === 'none') { askToConnect(u, st => setConn(u.id, st === 'accepted' ? 'connected' : 'requested')); return; }
    if (!group && conn === 'requested') { Alert.alert(t('conn.sent_title'), t('conn.sent', { name: label(u) })); return; }
    if (!group && conn === 'asked') {
      setBusy(true);
      try { await answerConnection(u.connection_id, 'accept'); }
      catch (e) { setBusy(false); Alert.alert(t('chat.failed'), e.message); return; }
    }
    if (group) {
      setPicked(p => (p.some(x => x.id === u.id) ? p.filter(x => x.id !== u.id) : [...p, u]));
      return;
    }
    setBusy(true);
    try {
      const id = await openDirectChat({ userId: u.id });
      navigation.replace('Chat', { id, title: label(u), type: 'dm', otherUserId: u.id });
    } catch (e) {
      if (e.code === 'not_connected') { setConn(u.id, e.connection); if (e.connection === 'none') askToConnect(u, st => setConn(u.id, st === 'accepted' ? 'connected' : 'requested')); }
      else Alert.alert(t('chat.cannot_message'), e.message);
    } finally { setBusy(false); }
  };

  // What tapping a result will do, shown on the right.
  const badge = (u) => {
    const conn = u.connection ?? 'connected';
    if (conn === 'connected') return <Ionicons name="chatbubble-outline" size={18} color={C.accent} />;
    const text = conn === 'asked' ? t('conn.accept') : conn === 'requested' ? t('conn.requested') : t('conn.connect');
    return <Text style={[s.pill, conn === 'requested' && s.pillDim]}>{text}</Text>;
  };

  const createGroup = async () => {
    if (addTo) {
      setBusy(true);
      try { await addGroupMembers(addTo, picked.map(u => u.username)); Alert.alert(t('chat.added')); navigation.goBack(); }
      catch (e) { Alert.alert(t('chat.failed'), e.message); }
      finally { setBusy(false); }
      return;
    }
    if (!name.trim()) { Alert.alert(t('chat.group_name_needed')); return; }
    if (!picked.length) { Alert.alert(t('chat.pick_people')); return; }
    setBusy(true);
    try {
      const id = await createGroupChat(name.trim(), picked.map(u => u.username));
      navigation.replace('Chat', { id, title: name.trim(), type: 'group', myRole: 'admin' });
    } catch (e) {
      Alert.alert(t('chat.failed'), e.message);
    } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn} accessibilityRole="button" accessibilityLabel={t('common.go_back')}>
          <Ionicons name={dirIcon('arrow-back')} size={20} color={C.text} />
        </TouchableOpacity>
        <Text style={s.title}>{addTo ? t('chat.add_people') : group ? t('chat.new_group') : t('chat.new')}</Text>
      </View>

      {!addTo && (
        <View style={s.tabs}>
          <TouchableOpacity style={[s.tab, !group && s.tabOn]} onPress={() => { setGroup(false); setPicked([]); }}>
            <Ionicons name="person-outline" size={15} color={!group ? C.accent : C.sub} />
            <Text style={[s.tabText, !group && s.tabTextOn]}>{t('chat.direct')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.tab, group && s.tabOn]} onPress={() => setGroup(true)}>
            <Ionicons name="people-outline" size={15} color={group ? C.accent : C.sub} />
            <Text style={[s.tabText, group && s.tabTextOn]}>{t('chat.group')}</Text>
          </TouchableOpacity>
        </View>
      )}

      {group && !addTo && (
        <TextInput style={s.input} value={name} onChangeText={setName} maxLength={80} placeholder={t('chat.group_name')} placeholderTextColor={C.dim} />
      )}

      <View style={s.searchWrap}>
        <Ionicons name="search" size={16} color={C.dim} />
        <TextInput style={s.search} value={q} onChangeText={setQ} autoCapitalize="none" autoCorrect={false} placeholder={t('chat.search_people')} placeholderTextColor={C.dim} />
        {searching && <ActivityIndicator size="small" color={C.accent} />}
      </View>

      {picked.length > 0 && (
        <View style={s.chips}>
          {picked.map(u => (
            <TouchableOpacity key={u.id} style={s.chip} onPress={() => tap(u)}>
              <Text style={s.chipText}>{label(u)}</Text>
              <Ionicons name="close" size={13} color={C.accent} />
            </TouchableOpacity>
          ))}
        </View>
      )}

      <FlatList
        data={results}
        keyExtractor={u => u.id}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={q.trim().length >= 2 && !searching ? <Text style={s.empty}>{t('chat.no_people')}</Text> : <Text style={s.empty}>{t('chat.search_hint')}{'\n\n'}{group ? t('conn.group_hint') : t('conn.why')}</Text>}
        renderItem={({ item }) => {
          const on = picked.some(x => x.id === item.id);
          return (
            <TouchableOpacity style={s.row} onPress={() => tap(item)} disabled={busy}>
              <View style={s.avatar}><Ionicons name="person" size={18} color={C.accent} /></View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={s.name}>{label(item)}</Text>
                <Text style={s.sub}>@{item.username}</Text>
              </View>
              {group ? ((item.connection ?? 'connected') === 'connected'
                  ? <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={on ? C.accent : C.dim} />
                  : <Text style={[s.pill, s.pillDim]}>{t('conn.not_connected')}</Text>)
                : badge(item)}
            </TouchableOpacity>
          );
        }}
      />

      {group && (
        <TouchableOpacity style={[s.primary, busy && { opacity: 0.6 }]} onPress={createGroup} disabled={busy}>
          {busy ? <ActivityIndicator color={C.bg} /> : <Text style={s.primaryText}>{addTo ? t('chat.add_selected', { n: picked.length }) : t('chat.create_group', { n: picked.length })}</Text>}
        </TouchableOpacity>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  backBtn: { width: 38, height: 38, borderRadius: 10, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontSize: 20, fontWeight: '900', marginLeft: 12 },
  tabs: { flexDirection: 'row', gap: 8, marginHorizontal: 16, marginBottom: 10 },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 10, borderWidth: 1, borderColor: C.border, paddingVertical: 10, backgroundColor: C.card },
  tabOn: { borderColor: C.accent + '88', backgroundColor: C.accent + '18' },
  tabText: { color: C.sub, fontWeight: '700' },
  tabTextOn: { color: C.accent },
  input: { marginHorizontal: 16, marginBottom: 10, backgroundColor: C.card, borderRadius: 10, borderWidth: 1, borderColor: C.border, color: C.text, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  searchWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, backgroundColor: C.card, borderRadius: 10, borderWidth: 1, borderColor: C.border, paddingHorizontal: 12, paddingVertical: 8 },
  search: { flex: 1, color: C.text, fontSize: 15, paddingVertical: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginHorizontal: 16, marginTop: 10 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 14, borderWidth: 1, borderColor: C.accent + '66', paddingHorizontal: 10, paddingVertical: 5 },
  chipText: { color: C.accent, fontSize: 13, fontWeight: '700' },
  empty: { color: C.sub, textAlign: 'center', marginTop: 30, marginHorizontal: 32, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.card, borderWidth: 1, borderColor: C.accent + '55', alignItems: 'center', justifyContent: 'center' },
  name: { color: C.text, fontSize: 15, fontWeight: '700' },
  sub: { color: C.sub, fontSize: 12, marginTop: 1 },
  pill: { color: C.accent, fontSize: 12, fontWeight: '800', borderWidth: 1, borderColor: C.accent + '88', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  pillDim: { color: C.sub, borderColor: C.border },
  primary: { backgroundColor: C.accent, borderRadius: 14, paddingVertical: 15, alignItems: 'center', margin: 16 },
  primaryText: { color: C.bg, fontWeight: '900', fontSize: 15 },
});
