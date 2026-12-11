/**
 * Group details: name and description, members, mute, and for admins the
 * invite link, adding people, and whether the group is public (listed in
 * Find groups for anglers in an emirate).
 */
import React, { useState, useCallback } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Alert, Share, Switch, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { fetchChatSettings, updateChatSettings, fetchConversationMembers, muteChat, leaveConversation, inviteLink } from '../services/api';
import { t, dirIcon } from '../i18n';
import { chatC as C } from './chatShared';
import { GROUP_EMIRATES, emirateName } from './groupShared';

export default function GroupInfoScreen({ route, navigation }) {
  const { id } = route.params ?? {};
  const [st, setSt] = useState(null);
  const [members, setMembers] = useState([]);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s1, m] = await Promise.all([fetchChatSettings(id), fetchConversationMembers(id)]);
      setSt(s1); setName(s1.name ?? ''); setDesc(s1.description ?? ''); setMembers(m);
    } catch (e) { Alert.alert(t('chat.failed'), e.message); }
  }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const admin = st?.my_role === 'admin';
  const save = async (patch) => {
    setBusy(true);
    try { setSt(await updateChatSettings(id, patch)); } catch (e) { Alert.alert(t('chat.failed'), e.message); }
    setBusy(false);
  };
  const muted = Boolean(st?.muted_until && st.muted_until > new Date().toISOString());
  const toggleMute = async () => {
    try { const r = await muteChat(id, muted ? 0 : -1); setSt(x => ({ ...x, muted_until: r.muted_until })); }
    catch (e) { Alert.alert(t('chat.failed'), e.message); }
  };
  const share = () => Share.share({ message: t('chat2.invite_share', { name: st?.name ?? '', link: inviteLink(st.invite_code) }) }).catch(() => {});
  const leave = () => Alert.alert(t('chat.leave_confirm'), undefined, [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('chat.leave_yes'), style: 'destructive', onPress: async () => {
      try { await leaveConversation(id); navigation.popToTop(); } catch (e) { Alert.alert(t('chat.failed'), e.message); }
    } },
  ]);

  if (!st) return <SafeAreaView style={s.safe}><ActivityIndicator color={C.accent} style={{ marginTop: 80 }} /></SafeAreaView>;
  const changed = name.trim() !== (st.name ?? '') || desc.trim() !== (st.description ?? '');

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn} accessibilityRole="button" accessibilityLabel={t('common.go_back')}>
          <Ionicons name={dirIcon('arrow-back')} size={20} color={C.text} />
        </TouchableOpacity>
        <Text style={s.title} numberOfLines={1}>{t('chat2.group_info')}</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={s.hero}>
          <View style={s.heroIcon}><Ionicons name="people" size={30} color={C.amber} /></View>
          {admin ? (
            <>
              <TextInput style={s.nameInput} value={name} onChangeText={setName} maxLength={80} placeholder={t('chat.group_name')} placeholderTextColor={C.dim} />
              <TextInput style={s.descInput} value={desc} onChangeText={setDesc} maxLength={300} multiline placeholder={t('chat2.description_ph')} placeholderTextColor={C.dim} />
              {changed && <TouchableOpacity style={s.smallBtn} onPress={() => save({ name: name.trim(), description: desc.trim() })} disabled={busy || !name.trim()}><Text style={s.smallBtnText}>{t('chat2.save')}</Text></TouchableOpacity>}
            </>
          ) : (
            <>
              <Text style={s.name}>{st.name}</Text>
              {st.description ? <Text style={s.desc}>{st.description}</Text> : null}
            </>
          )}
          <Text style={s.sub}>{t('chat.members', { n: st.member_count })}{st.is_public ? ` · ${t('chat2.public')}${st.emirate ? ` · ${emirateName(st.emirate)}` : ''}` : ''}</Text>
        </View>

        <TouchableOpacity style={s.row} onPress={toggleMute}>
          <Ionicons name={muted ? 'notifications-off' : 'notifications-outline'} size={20} color={C.accent} />
          <Text style={s.rowText}>{muted ? t('chat2.unmute') : t('chat2.mute')}</Text>
        </TouchableOpacity>

        {admin && (
          <>
            <Text style={s.section}>{t('chat2.invite_title')}</Text>
            {st.invite_code ? (
              <View style={s.box}>
                <Text style={s.link} selectable>{inviteLink(st.invite_code)}</Text>
                <View style={s.btnRow}>
                  <TouchableOpacity style={s.smallBtn} onPress={share}><Ionicons name="share-social" size={15} color={C.bg} /><Text style={s.smallBtnText}>{t('chat2.invite_share_btn')}</Text></TouchableOpacity>
                  <TouchableOpacity style={s.ghostBtn} onPress={() => Alert.alert(t('chat2.invite_reset'), t('chat2.invite_reset_text'), [{ text: t('common.cancel'), style: 'cancel' }, { text: t('chat2.invite_reset'), onPress: () => save({ invite: 'new' }) }])}><Text style={s.ghostText}>{t('chat2.invite_reset')}</Text></TouchableOpacity>
                  <TouchableOpacity style={s.ghostBtn} onPress={() => save({ invite: 'off' })}><Text style={s.ghostText}>{t('chat2.invite_off')}</Text></TouchableOpacity>
                </View>
              </View>
            ) : (
              <TouchableOpacity style={s.row} onPress={() => save({ invite: 'new' })} disabled={busy}>
                <Ionicons name="link" size={20} color={C.accent} /><Text style={s.rowText}>{t('chat2.invite_create')}</Text>
              </TouchableOpacity>
            )}
            <Text style={s.hint}>{t('chat2.invite_hint')}</Text>

            <Text style={s.section}>{t('chat2.public_title')}</Text>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Text style={[s.rowText, { flex: 1 }]}>{t('chat2.public_switch')}</Text>
              <Switch value={!!st.is_public} onValueChange={v => save({ is_public: v })} disabled={busy} trackColor={{ true: C.accent }} />
            </View>
            {st.is_public && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 8 }}>
                {GROUP_EMIRATES.map(e => (
                  <TouchableOpacity key={e} style={[s.chip, st.emirate === e && s.chipOn]} onPress={() => save({ emirate: st.emirate === e ? null : e })}>
                    <Text style={[s.chipText, st.emirate === e && s.chipTextOn]}>{emirateName(e)}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
            <Text style={s.hint}>{t('chat2.public_hint')}</Text>
          </>
        )}

        <Text style={s.section}>{t('chat.members', { n: members.length })}</Text>
        {admin && (
          <TouchableOpacity style={s.row} onPress={() => navigation.navigate('NewChat', { addTo: id, title: st.name })}>
            <Ionicons name="person-add" size={20} color={C.accent} /><Text style={s.rowText}>{t('chat.add_people')}</Text>
          </TouchableOpacity>
        )}
        {members.map(m => (
          <View key={m.user_id} style={s.member}>
            <View style={s.avatar}><Ionicons name="person" size={16} color={C.accent} /></View>
            <Text style={s.memberName} numberOfLines={1}>{m.profiles?.display_name || m.profiles?.username || t('common.angler')}</Text>
            {m.role === 'admin' && <Text style={s.badge}>{t('chat2.admin')}</Text>}
          </View>
        ))}

        <TouchableOpacity style={[s.row, { marginTop: 18 }]} onPress={leave}>
          <Ionicons name="exit-outline" size={20} color={C.red} /><Text style={[s.rowText, { color: C.red }]}>{t('chat.leave_group')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  backBtn: { width: 38, height: 38, borderRadius: 10, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontSize: 20, fontWeight: '900', marginLeft: 12, flex: 1 },
  hero: { alignItems: 'center', gap: 6, marginBottom: 12 },
  heroIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.card, borderWidth: 1, borderColor: C.amber + '66', alignItems: 'center', justifyContent: 'center' },
  name: { color: C.text, fontSize: 20, fontWeight: '900', textAlign: 'center' },
  desc: { color: C.sub, fontSize: 14, textAlign: 'center' },
  nameInput: { alignSelf: 'stretch', color: C.text, fontSize: 18, fontWeight: '800', textAlign: 'center', borderBottomWidth: 1, borderBottomColor: C.border, paddingVertical: 6 },
  descInput: { alignSelf: 'stretch', color: C.text, fontSize: 14, textAlign: 'center', borderBottomWidth: 1, borderBottomColor: C.border, paddingVertical: 6 },
  sub: { color: C.sub, fontSize: 12 },
  section: { color: C.sub, fontSize: 12, fontWeight: '900', marginTop: 18, marginBottom: 6, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: C.border },
  rowText: { color: C.text, fontSize: 15, fontWeight: '700' },
  box: { backgroundColor: C.card, borderRadius: 12, borderWidth: 1, borderColor: C.border, padding: 12, gap: 10 },
  link: { color: C.accent, fontSize: 13 },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  smallBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.accent, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  smallBtnText: { color: C.bg, fontWeight: '900', fontSize: 13 },
  ghostBtn: { borderRadius: 10, borderWidth: 1, borderColor: C.border, paddingHorizontal: 12, paddingVertical: 8 },
  ghostText: { color: C.sub, fontWeight: '800', fontSize: 13 },
  hint: { color: C.sub, fontSize: 12, lineHeight: 17, marginTop: 6 },
  chip: { borderRadius: 14, borderWidth: 1, borderColor: C.border, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: C.card },
  chipOn: { backgroundColor: C.accent, borderColor: C.accent },
  chipText: { color: C.text, fontSize: 13, fontWeight: '700' },
  chipTextOn: { color: C.bg },
  member: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: C.card, borderWidth: 1, borderColor: C.accent + '55', alignItems: 'center', justifyContent: 'center' },
  memberName: { flex: 1, color: C.text, fontSize: 15 },
  badge: { color: C.amber, fontSize: 11, fontWeight: '800', borderWidth: 1, borderColor: C.amber + '66', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2 },
});
