// Club settings, for the club's owner and admins: details, public/private,
// inviting anglers, managing members, and (owner only) deleting the club.
// The server enforces every permission; this screen only hides what a role cannot do.
import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View, Text, ScrollView, TextInput, TouchableOpacity, ActivityIndicator,
  Switch, Alert, StyleSheet,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { t, dirIcon } from '../i18n';
import { getUser } from '../services/auth';
import {
  fetchClub, fetchClubMembers, updateClub, inviteClubMember, removeClubMember,
  setClubMemberRole, deleteClub, searchMembers,
} from '../services/api';

const C = {
  bg: '#050e1f', surface: '#0a1628', card: '#0d1f3c', border: '#12305a',
  accent: '#00d4aa', text: '#e8f4fd', subtext: '#8ab4d4', muted: '#4a6b8a',
  amber: '#f39c12', red: '#e74c3c',
};

const shown = (m) => m.display_name || m.username || '';

export default function ClubSettingsScreen({ route, navigation }) {
  const { slug } = route.params ?? {};
  const [club, setClub] = useState(null);
  const [myRole, setMyRole] = useState(null);
  const [meId, setMeId] = useState(null);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNote, setSavedNote] = useState('');

  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState({});
  const [note, setNote] = useState('');
  const searchSeq = useRef(0);

  const load = useCallback(async () => {
    setError('');
    try {
      const [detail, list, user] = await Promise.all([fetchClub(slug), fetchClubMembers(slug), getUser()]);
      setClub(detail.club);
      setMyRole(detail.me?.role ?? null);
      setMeId(user?.id ?? null);
      setMembers(list.members ?? []);
      setName(detail.club?.name ?? '');
      setDescription(detail.club?.description ?? '');
      setIsPublic(detail.club?.visibility === 'public');
    } catch (err) {
      setError(err.message);
    }
  }, [slug]);

  useFocusEffect(useCallback(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]));

  // Angler search for invitations: names and usernames only, as elsewhere in the app.
  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) { setResults([]); setSearching(false); return; }
    const seq = ++searchSeq.current;
    setSearching(true);
    const timer = setTimeout(async () => {
      let found = [];
      try { found = await searchMembers(text); } catch { found = []; }
      if (seq !== searchSeq.current) return;
      setResults(found.filter(u => u.username && u.id !== meId));
      setSearching(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [q, meId]);

  const isOwner = myRole === 'owner';
  const canManage = myRole === 'owner' || myRole === 'admin';
  const word = (prefix, v) => { const k = `${prefix}.${v}`; const w = t(k); return w === k ? v : w; };

  const dirty = club && (name.trim() !== (club.name ?? '') || description.trim() !== (club.description ?? '')
    || (isPublic ? 'public' : 'private') !== club.visibility);

  async function save() {
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 80) { Alert.alert(t('club.name_length')); return; }
    setSaving(true); setSavedNote('');
    try {
      const res = await updateClub(slug, { name: trimmed, description: description.trim(), visibility: isPublic ? 'public' : 'private' });
      setClub(c => ({ ...c, ...res.club }));
      setSavedNote(t('club.saved'));
    } catch (err) {
      Alert.alert(err.message);
    }
    setSaving(false);
  }

  async function invite(user) {
    setBusy(b => ({ ...b, [user.id]: true })); setNote('');
    try {
      await inviteClubMember(slug, user.username);
      setNote(t('club.invite_sent', { name: shown(user) }));
      setQ(''); setResults([]);
      const list = await fetchClubMembers(slug);
      setMembers(list.members ?? []);
    } catch (err) {
      if (err.status === 409) setNote(t('club.already_member', { name: shown(user) }));
      else if (err.status === 404) setNote(t('club.user_not_found'));
      else Alert.alert(err.message);
    }
    setBusy(b => ({ ...b, [user.id]: false }));
  }

  async function changeRole(m, role) {
    setBusy(b => ({ ...b, [m.id]: true }));
    try {
      await setClubMemberRole(slug, m.id, role);
      setMembers(list => list.map(x => (x.id === m.id ? { ...x, role } : x)));
    } catch (err) {
      Alert.alert(err.message);
    }
    setBusy(b => ({ ...b, [m.id]: false }));
  }

  function confirmRemove(m) {
    const pending = m.status === 'invited';
    Alert.alert(
      pending ? t('club.cancel_invite') : t('club.remove_title', { name: shown(m) }),
      pending ? undefined : t('club.remove_text'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: pending ? t('club.cancel_invite') : t('club.remove'), style: 'destructive', onPress: async () => {
          setBusy(b => ({ ...b, [m.id]: true }));
          try {
            await removeClubMember(slug, m.id);
            setMembers(list => list.filter(x => x.id !== m.id));
          } catch (err) {
            Alert.alert(err.message);
          }
          setBusy(b => ({ ...b, [m.id]: false }));
        } },
      ],
    );
  }

  function confirmDelete() {
    Alert.alert(t('club.delete_confirm_title', { name: club?.name ?? '' }), t('club.delete_text'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('club.delete'), style: 'destructive', onPress: async () => {
        try {
          await deleteClub(slug);
          navigation.navigate('Clubs');
        } catch (err) {
          Alert.alert(err.message);
        }
      } },
    ]);
  }

  if (loading) {
    return <View style={[styles.container, styles.center]}><ActivityIndicator color={C.accent} /></View>;
  }
  if (error && !club) {
    return (
      <View style={[styles.container, styles.center]}>
        <Ionicons name="alert-circle" size={32} color={C.red} />
        <Text style={styles.error}>{error}</Text>
        <TouchableOpacity onPress={() => { setLoading(true); load().finally(() => setLoading(false)); }} style={styles.retryBtn}>
          <Text style={styles.retryText}>{t('common.retry')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Owner first, then admins, then members; pending invitations last.
  const rank = (m) => (m.status === 'invited' ? 3 : m.role === 'owner' ? 0 : m.role === 'admin' ? 1 : 2);
  const sorted = [...members].sort((a, b) => rank(a) - rank(b) || shown(a).localeCompare(shown(b)));

  return (
    <ScrollView style={styles.container} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 48 }}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} accessibilityLabel={t('common.go_back')}>
          <Ionicons name={dirIcon('arrow-back')} size={22} color={C.text} />
        </TouchableOpacity>
        <Text style={styles.title}>{t('club.settings_title')}</Text>
        <Text style={styles.sub}>{club?.name}</Text>
      </View>

      {!canManage && <Text style={[styles.hint, styles.section]}>{t('club.admin_hint')}</Text>}

      {canManage && <>
        {/* Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('club.details')}</Text>
          <Text style={styles.label}>{t('club.name_label')}</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} maxLength={80} placeholderTextColor={C.muted} />
          <Text style={styles.label}>{t('club.description_label')}</Text>
          <TextInput
            style={[styles.input, styles.multiline]} value={description} onChangeText={setDescription}
            multiline maxLength={1000} textAlignVertical="top"
            placeholder={t('club.description_placeholder')} placeholderTextColor={C.muted}
          />
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchLabel}>{t('club.public_label')}</Text>
              <Text style={styles.hint}>{isPublic ? t('club.public_on') : t('club.public_off')}</Text>
            </View>
            <Switch value={isPublic} onValueChange={setIsPublic} trackColor={{ true: C.accent, false: C.border }} thumbColor={C.text} />
          </View>
          <TouchableOpacity style={[styles.primaryBtn, (!dirty || saving) && styles.disabled]} onPress={save} disabled={!dirty || saving}>
            {saving ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>{t('club.save')}</Text>}
          </TouchableOpacity>
          {!!savedNote && !dirty && <Text style={styles.ok}>{savedNote}</Text>}
        </View>

        {/* Invite */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('club.invite_title')}</Text>
          <View style={styles.searchWrap}>
            <Ionicons name="search" size={16} color={C.muted} />
            <TextInput
              style={styles.search} value={q} onChangeText={setQ} autoCapitalize="none" autoCorrect={false}
              placeholder={t('club.invite_placeholder')} placeholderTextColor={C.muted}
            />
            {searching && <ActivityIndicator size="small" color={C.accent} />}
          </View>
          {results.map(u => {
            const existing = members.find(m => m.id === u.id);
            return (
              <View key={u.id} style={styles.personRow}>
                <View style={styles.avatar}><Text style={styles.initial}>{shown(u).charAt(0).toUpperCase()}</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.personName} numberOfLines={1}>{shown(u)}</Text>
                  <Text style={styles.personSub} numberOfLines={1}>@{u.username}</Text>
                </View>
                {existing
                  ? <Text style={styles.personSub}>{existing.status === 'invited' ? t('club.invited') : t('club.in_club')}</Text>
                  : <TouchableOpacity style={styles.smallBtn} onPress={() => invite(u)} disabled={busy[u.id]}>
                      {busy[u.id] ? <ActivityIndicator size="small" color={C.accent} /> : <Text style={styles.smallBtnText}>{t('club.invite')}</Text>}
                    </TouchableOpacity>}
              </View>
            );
          })}
          {q.trim().length >= 2 && !searching && results.length === 0 && <Text style={styles.hint}>{t('club.user_not_found')}</Text>}
          {!!note && <Text style={styles.ok}>{note}</Text>}
        </View>

        {/* Members */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('club.members')} · {members.filter(m => m.status === 'active').length}</Text>
          {sorted.map(m => {
            const self = m.id === meId;
            const pending = m.status === 'invited';
            // Owners may remove anyone but themselves; admins may remove members and invitations only.
            const canRemove = !self && m.role !== 'owner' && (isOwner || m.role === 'member' || pending);
            return (
              <View key={m.id} style={styles.memberCard}>
                <View style={styles.personRow}>
                  <View style={styles.avatar}><Text style={styles.initial}>{shown(m).charAt(0).toUpperCase()}</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.personName} numberOfLines={1}>{shown(m)}{self ? ` (${t('club.you')})` : ''}</Text>
                    <Text style={[styles.personSub, pending && { color: C.amber }]} numberOfLines={1}>
                      {pending ? t('club.pending') : word('club.role', m.role)}
                    </Text>
                  </View>
                  {busy[m.id] && <ActivityIndicator size="small" color={C.accent} />}
                </View>
                {!busy[m.id] && !self && (canRemove || (isOwner && !pending && m.role !== 'owner')) && (
                  <View style={styles.actions}>
                    {isOwner && !pending && m.role === 'member' && (
                      <TouchableOpacity style={styles.smallBtn} onPress={() => changeRole(m, 'admin')}><Text style={styles.smallBtnText}>{t('club.make_admin')}</Text></TouchableOpacity>
                    )}
                    {isOwner && !pending && m.role === 'admin' && (
                      <TouchableOpacity style={styles.smallBtn} onPress={() => changeRole(m, 'member')}><Text style={styles.smallBtnText}>{t('club.remove_admin')}</Text></TouchableOpacity>
                    )}
                    {canRemove && (
                      <TouchableOpacity style={[styles.smallBtn, styles.dangerBtn]} onPress={() => confirmRemove(m)}>
                        <Text style={[styles.smallBtnText, { color: C.red }]}>{pending ? t('club.cancel_invite') : t('club.remove')}</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </View>
            );
          })}
          <Text style={styles.hint}>{t('club.admin_hint')}</Text>
        </View>

        {/* Delete: owner only */}
        {isOwner && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: C.red }]}>{t('club.delete_title')}</Text>
            <Text style={styles.hint}>{t('club.delete_text')}</Text>
            <TouchableOpacity style={[styles.secondaryBtn, styles.dangerBtn]} onPress={confirmDelete}>
              <Ionicons name="trash-outline" size={15} color={C.red} />
              <Text style={[styles.secondaryBtnText, { color: C.red }]}> {t('club.delete')}</Text>
            </TouchableOpacity>
          </View>
        )}
      </>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  center: { alignItems: 'center', justifyContent: 'center', padding: 32 },
  header: { padding: 16, paddingTop: 12 },
  backBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  title: { fontSize: 22, fontWeight: '800', color: C.text },
  sub: { fontSize: 13, color: C.subtext, marginTop: 4 },
  section: { paddingHorizontal: 16, marginBottom: 26 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: C.text, marginBottom: 10 },
  label: { fontSize: 12, color: C.subtext, marginBottom: 6, marginTop: 8 },
  input: { backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderRadius: 10, color: C.text, fontSize: 15, paddingHorizontal: 12, paddingVertical: 10 },
  multiline: { minHeight: 96 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16 },
  switchLabel: { fontSize: 14, fontWeight: '600', color: C.text },
  hint: { fontSize: 12, color: C.muted, marginTop: 6, lineHeight: 17 },
  ok: { fontSize: 12, color: C.accent, marginTop: 8 },
  primaryBtn: { marginTop: 16, backgroundColor: C.accent, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  primaryBtnText: { color: '#000', fontWeight: '700', fontSize: 14 },
  disabled: { opacity: 0.4 },
  secondaryBtn: { marginTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: C.card, borderRadius: 10, paddingVertical: 10, borderWidth: 1, borderColor: C.border },
  secondaryBtnText: { color: C.accent, fontWeight: '600', fontSize: 13 },
  dangerBtn: { borderColor: `${C.red}80` },
  searchWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.card, borderRadius: 10, borderWidth: 1, borderColor: C.border, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 6 },
  search: { flex: 1, color: C.text, fontSize: 15, paddingVertical: 2 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: `${C.accent}20`, alignItems: 'center', justifyContent: 'center' },
  initial: { color: C.accent, fontWeight: '700', fontSize: 14 },
  personName: { fontSize: 14, color: C.text, fontWeight: '600' },
  personSub: { fontSize: 12, color: C.muted, marginTop: 1 },
  memberCard: { backgroundColor: C.card, borderRadius: 12, borderWidth: 1, borderColor: C.border, paddingHorizontal: 12, paddingVertical: 4, marginBottom: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 10 },
  smallBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, minWidth: 64, alignItems: 'center' },
  smallBtnText: { color: C.accent, fontSize: 12, fontWeight: '600' },
  error: { color: C.red, marginTop: 10, textAlign: 'center' },
  retryBtn: { marginTop: 12, paddingHorizontal: 18, paddingVertical: 8, backgroundColor: C.card, borderRadius: 8 },
  retryText: { color: C.accent, fontWeight: '600' },
});
