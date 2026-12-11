import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, FlatList, StyleSheet,
  TextInput, ScrollView, RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import * as Location from 'expo-location';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { emirates } from '../data/topSpots';
import { getCachedSpots, refreshSpots, kmBetween } from '../services/spots';
import { t, dirIcon, getLanguage } from '../i18n';

const fmtKm = km => (km < 1 ? `${Math.round(km * 1000)} m` : `${km < 10 ? km.toFixed(1) : Math.round(km)} km`);

const C = {
  bg: '#050e1f',
  surface: '#0a1628',
  card: '#0d1f3c',
  border: '#12305a',
  accent: '#00d4aa',
  blue: '#4fc3f7',
  text: '#ddeeff',
  sub: '#6a9fc0',
  dim: '#2a4a6a',
};

export default function SpotsScreen({ navigation }) {
  const [query, setQuery] = useState('');
  const [selectedEmirate, setSelectedEmirate] = useState('All');
  const [spots, setSpots] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [here, setHere] = useState(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    let live = true;
    getCachedSpots().then(list => { if (live) setSpots(list); });
    return () => { live = false; };
  }, []);

  // Fetch the latest guide when the tab is shown (it is only fetched again after six hours, or when pulled down).
  useFocusEffect(useCallback(() => {
    let live = true;
    refreshSpots().then(list => { if (live) setSpots(list); });
    return () => { live = false; };
  }, [getLanguage()]));

  const onRefresh = async () => {
    setRefreshing(true);
    setSpots(await refreshSpots({ force: true }));
    setRefreshing(false);
  };

  const toggleNearest = async () => {
    if (here) { setHere(null); return; }
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const p = (await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
        if (p) setHere({ latitude: p.coords.latitude, longitude: p.coords.longitude });
      }
    } catch { /* stays in the usual order */ }
    setLocating(false);
  };

  const filtered = useMemo(() => {
    const list = spots.filter(spot => {
      const matchesEmirate = selectedEmirate === 'All' || spot.emirate === selectedEmirate;
      const q = query.toLowerCase();
      const matchesQuery =
        spot.name.toLowerCase().includes(q) ||
        spot.emirate.toLowerCase().includes(q) ||
        spot.targetSpecies.some(s => s.toLowerCase().includes(q));
      return matchesEmirate && matchesQuery;
    });
    if (!here) return list;
    return list.map(s => ({ ...s, km: s.confirmed ? kmBetween(here, s) : undefined }))
      .sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
  }, [spots, query, selectedEmirate, here]);

  const renderItem = ({ item }) => (
    <TouchableOpacity
      style={styles.card}
      onPress={() => navigation.navigate('SpotDetail', { spot: item })}
      activeOpacity={0.9}
    >
      <View style={styles.cardHeader}>
        <View style={styles.iconWrap}>
          <Ionicons name="location" size={20} color={C.accent} />
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.cardName}>{item.name}</Text>
          <Text style={styles.cardEmirate}>
            {item.emirate}{item.accessLabel ? ` · ${item.accessLabel}` : ''}{item.km != null ? ` · ${t('guide.away', { d: fmtKm(item.km) })}` : ''}
          </Text>
          {item.community && <Text style={styles.communityTag}>{t('guide.added_by_anglers')}</Text>}
        </View>
        <Ionicons name={dirIcon('chevron-forward')} size={18} color={C.dim} />
      </View>
      <Text style={styles.cardDesc} numberOfLines={2}>{item.description}</Text>
      <View style={styles.speciesRow}>
        {item.targetSpecies.slice(0, 3).map((s, i) => (
          <View key={i} style={styles.speciesPill}>
            <Text style={styles.speciesText}>{s}</Text>
          </View>
        ))}
        {item.targetSpecies.length > 3 && (
          <Text style={styles.moreText}>+{item.targetSpecies.length - 3}</Text>
        )}
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t('spots.title')}</Text>
          <Text style={styles.subtitle}>{t('spots.count', { n: filtered.length })}</Text>
        </View>
        <TouchableOpacity
          style={[styles.headerBtn, { marginRight: 8 }]}
          onPress={() => navigation.navigate('AddSpot')}
          accessibilityRole="button"
        >
          <Ionicons name="add-circle-outline" size={16} color={C.accent} />
          <Text style={styles.headerBtnText}>{t('guide.add_spot')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.headerBtn}
          onPress={() => navigation.navigate('Charters')}
        >
          <Ionicons name="boat" size={16} color={C.accent} />
          <Text style={styles.headerBtnText}>{t('spots.charters')}</Text>
        </TouchableOpacity>
      </View>

      {/* Search */}
      <View style={styles.searchWrap}>
        <Ionicons name="search" size={16} color={C.dim} style={{ marginRight: 8 }} />
        <TextInput
          style={styles.searchInput}
          placeholder={t('spots.search')}
          placeholderTextColor={C.dim}
          value={query}
          onChangeText={setQuery}
        />
        {query.length > 0 && (
          <TouchableOpacity onPress={() => setQuery('')}>
            <Ionicons name="close-circle" size={16} color={C.dim} />
          </TouchableOpacity>
        )}
      </View>

      {/* Emirate filter */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterScroll}
      >
        <TouchableOpacity
          style={[styles.filterPill, here && styles.filterPillActive]}
          onPress={toggleNearest}
          accessibilityRole="switch"
          accessibilityState={{ checked: !!here }}
        >
          <Text style={[styles.filterText, here && styles.filterTextActive]}>
            <Ionicons name="locate" size={12} /> {locating ? t('guide.locating') : t('guide.nearest')}
          </Text>
        </TouchableOpacity>
        {emirates.map(e => (
          <TouchableOpacity
            key={e}
            style={[styles.filterPill, selectedEmirate === e && styles.filterPillActive]}
            onPress={() => setSelectedEmirate(e)}
          >
            <Text style={[styles.filterText, selectedEmirate === e && styles.filterTextActive]}>{e === 'All' ? t('common.all') : e}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {filtered.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="location-outline" size={48} color={C.dim} />
          <Text style={styles.emptyTitle}>{t('spots.none')}</Text>
          <Text style={styles.emptyText}>{t('spots.none_text')}</Text>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={item => item.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingBottom: 24 }}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.accent} />}
          ListFooterComponent={
            <TouchableOpacity style={styles.addCard} onPress={() => navigation.navigate('AddSpot')} activeOpacity={0.88}>
              <Ionicons name="add-circle" size={22} color={C.accent} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={styles.cardName}>{t('guide.add_spot_title')}</Text>
                <Text style={styles.cardEmirate}>{t('guide.add_spot_hint')}</Text>
              </View>
            </TouchableOpacity>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 10 },
  title: { color: C.text, fontSize: 22, fontWeight: '900', letterSpacing: 1 },
  subtitle: { color: C.sub, fontSize: 13, marginTop: 2 },
  headerBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: C.card, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6,
    borderWidth: 1, borderColor: C.border,
  },
  headerBtnText: { color: C.accent, fontSize: 12, fontWeight: '700' },

  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.card,
    borderRadius: 12,
    marginHorizontal: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    color: C.text,
    fontSize: 14,
    paddingVertical: 0,
  },

  filterScroll: { paddingHorizontal: 16, paddingBottom: 10, gap: 8 },
  filterPill: {
    backgroundColor: C.card,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: C.border,
    marginRight: 8,
  },
  filterPillActive: {
    backgroundColor: C.accent + '22',
    borderColor: C.accent + '66',
  },
  filterText: { color: C.sub, fontSize: 12, fontWeight: '600' },
  filterTextActive: { color: C.accent, fontWeight: '700' },

  center: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 },
  emptyTitle: { color: C.text, fontSize: 17, fontWeight: '700', marginTop: 16 },
  emptyText: { color: C.sub, fontSize: 13, textAlign: 'center', lineHeight: 20, marginTop: 8 },

  card: {
    backgroundColor: C.card,
    borderRadius: 14,
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: C.border,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center' },
  iconWrap: {
    width: 40, height: 40,
    borderRadius: 10,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardName: { color: C.text, fontSize: 15, fontWeight: '700' },
  cardEmirate: { color: C.sub, fontSize: 12, marginTop: 1 },
  cardDesc: { color: C.sub, fontSize: 12, lineHeight: 18, marginTop: 10 },
  speciesRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10, flexWrap: 'wrap', gap: 6 },
  speciesPill: {
    backgroundColor: C.surface,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: C.border,
  },
  speciesText: { color: C.accent, fontSize: 10, fontWeight: '700' },
  moreText: { color: C.dim, fontSize: 10, fontWeight: '600' },
  communityTag: { color: '#ffb74d', fontSize: 10, fontWeight: '700', marginTop: 3 },
  addCard: {
    flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 4, padding: 14,
    borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: C.accent + '88', backgroundColor: C.surface,
  },
});
