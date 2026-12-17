import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, ScrollView, Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { useFocusEffect } from '@react-navigation/native';

import { isLoggedIn, getUser, logout } from '../services/auth';
import { deleteAccount, getMyProfile, getAiAllowance } from '../services/api';
import { getSightingCount, getUniqueSpeciesCount } from '../services/database';
import LoginScreen from './LoginScreen';
import { t, dirIcon } from '../i18n';
import LanguagePicker from '../components/LanguagePicker';

const C = {
  bg: '#050e1f',
  surface: '#0a1628',
  card: '#0d1f3c',
  border: '#12305a',
  accent: '#00d4aa',
  text: '#ddeeff',
  sub: '#6a9fc0',
  dim: '#2a4a6a',
};

export default function ProfileScreen({ route, navigation }) {
  const { onLogout } = route.params ?? {};
  const [loggedIn, setLoggedIn] = useState(null);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [allowance, setAllowance] = useState(null);
  const [catchCount, setCatchCount] = useState(null);
  const [speciesCount, setSpeciesCount] = useState(null);

  const load = async () => {
    const ok = await isLoggedIn();
    setLoggedIn(ok);
    if (ok) {
      const [u, catches, species] = await Promise.all([
        getUser(),
        getSightingCount(),
        getUniqueSpeciesCount(),
      ]);
      setUser(u);
      getMyProfile().then(setProfile);
      getAiAllowance().then(setAllowance);
      setCatchCount(catches);
      setSpeciesCount(species);
    } else {
      setUser(null);
      setCatchCount(null);
      setSpeciesCount(null);
    }
  };

  useFocusEffect(
    React.useCallback(() => {
      load();
    }, [])
  );

  const handleLogout = () => {
    Alert.alert(
      t('profile.sign_out'),
      t('profile.sign_out_confirm'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('profile.sign_out'),
          style: 'destructive',
          onPress: async () => {
            await logout();
            setLoggedIn(false);
            setUser(null);
            onLogout?.();
          },
        },
      ]
    );
  };

  const signedOut = async () => {
    await logout();
    setLoggedIn(false);
    setUser(null);
    onLogout?.();
  };

  const handleDelete = () => {
    Alert.alert(
      t('profile.delete_title'),
      t('profile.delete_text'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('profile.delete_account'),
          style: 'destructive',
          onPress: async () => {
            try {
              const result = await deleteAccount();
              await signedOut();
              Alert.alert(result.deleted ? t('profile.deleted_title') : t('profile.request_received'), result.deleted ? t('profile.deleted_text') : result.message);
            } catch (err) {
              Alert.alert(t('profile.delete_failed'), err.message === 'SESSION_EXPIRED' ? t('profile.sign_in_again') : err.message);
            }
          },
        },
      ]
    );
  };

  if (loggedIn === null) {
    return (
      <SafeAreaView style={styles.safe}>
        <ActivityIndicator color={C.accent} style={{ flex: 1 }} />
      </SafeAreaView>
    );
  }

  if (!loggedIn) {
    return (
      <LoginScreen
        onLogin={() => {
          load();
        }}
      />
    );
  }

  const displayName = profile?.display_name || user?.user_metadata?.display_name || user?.user_metadata?.full_name || user?.email || t('profile.angler');
  const username = profile?.username || user?.user_metadata?.username || null;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <Ionicons name={dirIcon('arrow-back')} size={20} color={C.text} />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.eyebrow}>// {t('profile.account')}</Text>
            <Text style={styles.title}>{t('profile.title')}</Text>
          </View>
        </View>

        {/* User card */}
        <View style={styles.userCard}>
          <View style={styles.avatar}>
            <Ionicons name="person" size={36} color={C.accent} />
          </View>
          <View style={{ marginLeft: 16, flex: 1 }}>
            <Text style={styles.userName}>{displayName}</Text>
            <Text style={styles.userEmail}>{user?.email}</Text>
            <View style={styles.badgeRow}>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>UAE ANGLER</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Stats */}
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Ionicons name="fish-outline" size={20} color={C.accent} />
            <Text style={styles.statLabel}>{t('profile.catches')}</Text>
            <Text style={styles.statValue}>
              {catchCount === null ? '—' : catchCount}
            </Text>
          </View>
          <View style={styles.statCard}>
            <Ionicons name="trophy-outline" size={20} color={C.accent} />
            <Text style={styles.statLabel}>{t('profile.species')}</Text>
            <Text style={styles.statValue}>
              {speciesCount === null ? '—' : speciesCount}
            </Text>
          </View>
          <View style={styles.statCard}>
            <Ionicons name="location-outline" size={20} color={C.accent} />
            <Text style={styles.statLabel}>{t('profile.spots')}</Text>
            <Text style={styles.statValue}>—</Text>
          </View>
        </View>

        {/* AI allowance: free each month, raised by Premium on the account */}
        {allowance?.features ? (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>// {t('profile.ai_title')}</Text>
            <View style={styles.aiCard}>
              {allowance.premium ? <Text style={styles.aiPremium}>{t('profile.ai_premium')}</Text> : null}
              {['identify', 'pollution'].map((f) => {
                const a = allowance.features[f];
                if (!a) return null;
                return (
                  <Text key={f} style={styles.aiLine}>
                    {t(`profile.ai_${f}`, { left: a.remaining, n: a.allowance })}
                  </Text>
                );
              })}
              {!allowance.premium ? <Text style={styles.aiHint}>{t('profile.ai_bonus')}</Text> : null}
            </View>
          </View>
        ) : null}

        {/* Actions */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>// {t('profile.settings')}</Text>

          <TouchableOpacity
            style={styles.actionRow}
            onPress={() => Linking.openURL(username ? `https://uaeangler.com/creators/${encodeURIComponent(username)}` : 'https://uaeangler.com/settings')}
          >
            <Ionicons name="globe-outline" size={18} color={C.sub} />
            <View style={{ flex: 1 }}>
              <Text style={styles.actionText}>{username ? t('profile.creator_profile') : t('profile.set_up_profile')}</Text>
              <Text style={styles.actionUrl} numberOfLines={1}>
                {username ? `uaeangler.com/creators/${username}` : t('profile.choose_username')}
              </Text>
            </View>
            <Ionicons name="open-outline" size={14} color={C.dim} />
          </TouchableOpacity>

          <LanguagePicker style={{ marginVertical: 10 }} />

          <TouchableOpacity style={styles.actionRow} onPress={handleLogout}>
            <Ionicons name="log-out-outline" size={18} color="#ef5350" />
            <Text style={[styles.actionText, { color: '#ef5350' }]}>{t('profile.sign_out')}</Text>
            <Ionicons name={dirIcon('chevron-forward')} size={14} color={C.dim} />
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionRow} onPress={handleDelete} accessibilityRole="button" accessibilityLabel={t('profile.delete_account')}>
            <Ionicons name="trash-outline" size={18} color="#ef5350" />
            <Text style={[styles.actionText, { color: '#ef5350' }]}>{t('profile.delete_account')}</Text>
            <Ionicons name={dirIcon('chevron-forward')} size={14} color={C.dim} />
          </TouchableOpacity>
        </View>

        <View style={{ height: 40 }} />
        <Text style={{ color: '#4a7fa8', fontSize: 11, textAlign: 'center', marginVertical: 18 }}>
          Ocean Sentinel {Constants.expoConfig?.version ?? ''}{Updates.updateId && !Updates.isEmbeddedLaunch ? ` · ${t('profile.update', { id: Updates.updateId.slice(0, 8) })}` : ''}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  scroll: { flex: 1 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 8,
  },
  backBtn: {
    width: 38, height: 38,
    borderRadius: 10,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { color: C.sub, fontSize: 9, fontWeight: '700', letterSpacing: 2 },
  title: { color: C.text, fontSize: 18, fontWeight: '900', letterSpacing: 1 },

  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.card,
    borderRadius: 16,
    padding: 18,
    marginHorizontal: 16,
    borderWidth: 1,
    borderColor: C.border,
  },
  avatar: {
    width: 64, height: 64,
    borderRadius: 32,
    backgroundColor: C.surface,
    borderWidth: 2,
    borderColor: C.accent + '44',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userName: { color: C.text, fontSize: 18, fontWeight: '800' },
  userEmail: { color: C.sub, fontSize: 13, marginTop: 2 },
  badgeRow: { flexDirection: 'row', marginTop: 8 },
  badge: {
    backgroundColor: C.accent + '22',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: C.accent + '44',
  },
  badgeText: { color: C.accent, fontSize: 10, fontWeight: '700', letterSpacing: 1 },

  statsRow: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 16,
    gap: 10,
  },
  statCard: {
    flex: 1,
    backgroundColor: C.card,
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: C.border,
  },
  statLabel: { color: C.sub, fontSize: 10, fontWeight: '700', letterSpacing: 1, marginTop: 6 },
  statValue: { color: C.text, fontSize: 18, fontWeight: '800', marginTop: 2 },

  section: { marginTop: 24, paddingHorizontal: 16 },
  sectionLabel: {
    color: C.accent,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 2,
    marginBottom: 10,
  },

  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.card,
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: C.border,
    gap: 10,
  },
  actionText: { color: C.text, fontSize: 14, fontWeight: '600', flex: 1 },
  actionUrl: { color: C.dim, fontSize: 12, marginTop: 2 },
  aiCard: { backgroundColor: C.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: C.border, gap: 6 },
  aiPremium: { color: C.accent, fontSize: 13, fontWeight: '700' },
  aiLine: { color: C.text, fontSize: 14 },
  aiHint: { color: C.dim, fontSize: 12, marginTop: 2 },
});
