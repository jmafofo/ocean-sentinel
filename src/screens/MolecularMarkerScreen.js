import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Alert,
  ScrollView, ActivityIndicator, TextInput, Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';

import {
  identifyByEdna,
  identifyBySNP,
  identifyByMicrosatellite,
  hybridMolecularIdentification,
  validateEdnaBarcode,
} from '../services/molecularIdentifier';
import { t, dirIcon } from '../i18n';

const TABS = ['eDNA', 'SNP', 'Microsatellite', 'Hybrid'];
// Tab ids stay fixed; these keys give their visible labels.
const TAB_LABEL_KEYS = { eDNA: 'molecular.tab_edna', SNP: 'molecular.tab_snp', Microsatellite: 'molecular.tab_microsatellite', Hybrid: 'molecular.tab_hybrid' };

export default function MolecularMarkerScreen({ navigation }) {
  const [activeTab, setActiveTab] = useState('eDNA');
  const [analyzing, setAnalyzing] = useState(false);
  const [ednaSequence, setEdnaSequence] = useState('');
  const [snpData, setSnpData] = useState('');
  const [microsatelliteData, setMicrosatelliteData] = useState('');
  const [results, setResults] = useState(null);

  // ── eDNA Analysis ─────────────────────────────────────────────────
  const runEdnaAnalysis = async () => {
    if (!ednaSequence.trim()) {
      Alert.alert(t('molecular.input_required'), t('molecular.edna_input_needed'));
      return;
    }

    setAnalyzing(true);
    try {
      if (!validateEdnaBarcode(ednaSequence)) {
        throw new Error(t('molecular.edna_invalid'));
      }

      const analysisResults = await identifyByEdna(ednaSequence);
      setResults({
        method: t('molecular.method_edna'),
        results: analysisResults,
        input: t('molecular.input_bp', { n: ednaSequence.length }),
      });
    } catch (err) {
      Alert.alert(t('molecular.edna_failed'), err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  // ── SNP Analysis ──────────────────────────────────────────────────
  const runSnpAnalysis = async () => {
    if (!snpData.trim()) {
      Alert.alert(t('molecular.input_required'), t('molecular.snp_input_needed'));
      return;
    }

    setAnalyzing(true);
    try {
      const snpArray = JSON.parse(snpData);
      if (!Array.isArray(snpArray)) {
        throw new Error(t('molecular.snp_must_be_array'));
      }

      const analysisResults = await identifyBySNP(snpArray);
      setResults({
        method: t('molecular.method_snp'),
        results: analysisResults,
        input: t('molecular.input_snps', { n: snpArray.length }),
      });
    } catch (err) {
      Alert.alert(t('molecular.snp_failed'), err.message || t('molecular.invalid_json'));
    } finally {
      setAnalyzing(false);
    }
  };

  // ── Microsatellite Analysis ───────────────────────────────────────
  const runMicrosatelliteAnalysis = async () => {
    if (!microsatelliteData.trim()) {
      Alert.alert(t('molecular.input_required'), t('molecular.micro_input_needed'));
      return;
    }

    setAnalyzing(true);
    try {
      const markerData = JSON.parse(microsatelliteData);
      if (typeof markerData !== 'object' || Array.isArray(markerData)) {
        throw new Error(t('molecular.micro_must_be_object'));
      }

      const analysisResults = await identifyByMicrosatellite(markerData);
      setResults({
        method: t('molecular.method_micro'),
        results: analysisResults,
        input: t('molecular.input_markers', { n: Object.keys(markerData).length }),
      });
    } catch (err) {
      Alert.alert(t('molecular.micro_failed'), err.message || t('molecular.invalid_json'));
    } finally {
      setAnalyzing(false);
    }
  };

  // ── View detailed results ─────────────────────────────────────────
  const viewDetailedResults = () => {
    if (results && results.results.length > 0) {
      navigation.navigate('Identification', {
        results: results.results,
        molecularMethod: results.method,
        molecularInput: results.input,
      });
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* ── Header ──────────────────────────────────────────── */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <Ionicons name={dirIcon('arrow-back')} size={24} color="#00d4aa" />
          </TouchableOpacity>
          <Text style={styles.title}>{t('molecular.title')}</Text>
          <View style={{ width: 24 }} />
        </View>

        {/* ── Info card ────────────────────────────────────────── */}
        <View style={styles.infoCard}>
          <Ionicons name="flask-outline" size={24} color="#00d4aa" style={{ marginBottom: 8 }} />
          <Text style={styles.infoTitle}>{t('molecular.info_title')}</Text>
          <Text style={styles.infoText}>
            {t('molecular.info_text')}
          </Text>
        </View>

        {/* ── Tab bar ─────────────────────────────────────────── */}
        <View style={styles.tabBar}>
          {TABS.map((tab) => (
            <TouchableOpacity
              key={tab}
              style={[styles.tab, activeTab === tab && styles.tabActive]}
              onPress={() => setActiveTab(tab)}
            >
              <Text style={[styles.tabLabel, activeTab === tab && styles.tabLabelActive]}>
                {t(TAB_LABEL_KEYS[tab])}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* ── Content views ───────────────────────────────────── */}
        {activeTab === 'eDNA' && (
          <View style={styles.content}>
            <Text style={styles.label}>{t('molecular.edna_label')}</Text>
            <Text style={styles.hint}>
              {t('molecular.edna_hint')}
            </Text>
            <TextInput
              style={styles.input}
              placeholder="ATGCCACTATTCGCCGTTATTGGT..."
              placeholderTextColor="#4a7fa8"
              value={ednaSequence}
              onChangeText={setEdnaSequence}
              multiline
              scrollEnabled
              editable={!analyzing}
              selectionColor="#00d4aa"
            />
            <View style={styles.charCount}>
              <Text style={styles.charCountText}>
                {t('molecular.bp_count', { n: ednaSequence.length })} · {ednaSequence.length > 0 ? t('molecular.valid') : t('molecular.enter_sequence')}
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.analyzeBtn, analyzing && styles.analyzeBtnDisabled]}
              onPress={runEdnaAnalysis}
              disabled={analyzing}
            >
              {analyzing ? (
                <ActivityIndicator color="#0a1628" size="small" />
              ) : (
                <>
                  <Ionicons name="analytics-outline" size={18} color="#0a1628" />
                  <Text style={styles.analyzeBtnText}>{t('molecular.analyze_barcode')}</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}

        {activeTab === 'SNP' && (
          <View style={styles.content}>
            <Text style={styles.label}>{t('molecular.snp_label')}</Text>
            <Text style={styles.hint}>
              {t('molecular.snp_hint')} [{"{ snpName: 'SNP_001', allele1: 'A', allele2: 'T' }"}]
            </Text>
            <TextInput
              style={styles.input}
              placeholder={`[
  { "snpName": "TUNA_SNP_001", "allele1": "C", "allele2": "C" },
  { "snpName": "TUNA_SNP_002", "allele1": "T", "allele2": "T" }
]`}
              placeholderTextColor="#4a7fa8"
              value={snpData}
              onChangeText={setSnpData}
              multiline
              scrollEnabled
              editable={!analyzing}
              selectionColor="#00d4aa"
            />
            <TouchableOpacity
              style={[styles.analyzeBtn, analyzing && styles.analyzeBtnDisabled]}
              onPress={runSnpAnalysis}
              disabled={analyzing}
            >
              {analyzing ? (
                <ActivityIndicator color="#0a1628" size="small" />
              ) : (
                <>
                  <Ionicons name="analytics-outline" size={18} color="#0a1628" />
                  <Text style={styles.analyzeBtnText}>{t('molecular.analyze_snps')}</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}

        {activeTab === 'Microsatellite' && (
          <View style={styles.content}>
            <Text style={styles.label}>{t('molecular.micro_label')}</Text>
            <Text style={styles.hint}>
              {t('molecular.micro_hint')} {"{"}Marker1: 189, Marker2: 134{"}"}
            </Text>
            <TextInput
              style={styles.input}
              placeholder={`{
  "Ttat-1": 189,
  "Ttat-2": 134,
  "Ttat-3": 245
}`}
              placeholderTextColor="#4a7fa8"
              value={microsatelliteData}
              onChangeText={setMicrosatelliteData}
              multiline
              scrollEnabled
              editable={!analyzing}
              selectionColor="#00d4aa"
            />
            <TouchableOpacity
              style={[styles.analyzeBtn, analyzing && styles.analyzeBtnDisabled]}
              onPress={runMicrosatelliteAnalysis}
              disabled={analyzing}
            >
              {analyzing ? (
                <ActivityIndicator color="#0a1628" size="small" />
              ) : (
                <>
                  <Ionicons name="analytics-outline" size={18} color="#0a1628" />
                  <Text style={styles.analyzeBtnText}>{t('molecular.analyze_markers')}</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}

        {activeTab === 'Hybrid' && (
          <View style={styles.content}>
            <Text style={styles.label}>{t('molecular.hybrid_label')}</Text>
            <Text style={styles.hint}>
              {t('molecular.hybrid_hint')}
            </Text>
            <TouchableOpacity style={styles.methodCard} onPress={() => setActiveTab('eDNA')}>
              <Ionicons name="flask-outline" size={20} color="#00d4aa" />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.methodName}>{t('molecular.step_edna')}</Text>
                <Text style={styles.methodStatus}>
                  {ednaSequence.length > 0 ? t('molecular.ready') : t('molecular.pending')}
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity style={styles.methodCard} onPress={() => setActiveTab('SNP')}>
              <Ionicons name="flask-outline" size={20} color="#00d4aa" />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.methodName}>{t('molecular.step_snp')}</Text>
                <Text style={styles.methodStatus}>
                  {snpData.length > 0 ? t('molecular.ready') : t('molecular.pending')}
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.methodCard}
              onPress={() => setActiveTab('Microsatellite')}
            >
              <Ionicons name="flask-outline" size={20} color="#00d4aa" />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.methodName}>{t('molecular.step_micro')}</Text>
                <Text style={styles.methodStatus}>
                  {microsatelliteData.length > 0 ? t('molecular.ready') : t('molecular.pending')}
                </Text>
              </View>
            </TouchableOpacity>

            <Text style={styles.hybridInfo}>
              {t('molecular.hybrid_info')}
            </Text>

            <TouchableOpacity
              style={[
                styles.analyzeBtn,
                (analyzing ||
                  !(ednaSequence.length > 0 || snpData.length > 0 || microsatelliteData.length > 0)) &&
                  styles.analyzeBtnDisabled,
              ]}
              onPress={() => {
                setAnalyzing(true);
                setTimeout(() => {
                  try {
                    const hybridResults = hybridMolecularIdentification({
                      edna: ednaSequence.length > 0 ? results?.results || [] : null,
                      snp: snpData.length > 0 ? results?.results || [] : null,
                      microsatellite: microsatelliteData.length > 0 ? results?.results || [] : null,
                    });
                    setResults({
                      method: t('molecular.method_hybrid'),
                      results: hybridResults,
                      input: t('molecular.input_multiple'),
                    });
                  } catch (err) {
                    Alert.alert(t('molecular.hybrid_failed'), err.message);
                  } finally {
                    setAnalyzing(false);
                  }
                }, 500);
              }}
              disabled={
                analyzing ||
                !(ednaSequence.length > 0 || snpData.length > 0 || microsatelliteData.length > 0)
              }
            >
              {analyzing ? (
                <ActivityIndicator color="#0a1628" size="small" />
              ) : (
                <>
                  <Ionicons name="shuffle-outline" size={18} color="#0a1628" />
                  <Text style={styles.analyzeBtnText}>{t('molecular.hybrid_analysis')}</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* ── Results ─────────────────────────────────────────── */}
        {results && (
          <View style={styles.resultsCard}>
            <View style={styles.resultsHeader}>
              <View>
                <Text style={styles.resultsMethod}>{results.method}</Text>
                <Text style={styles.resultsInput}>{results.input}</Text>
              </View>
              <Ionicons name="checkmark-circle" size={24} color="#00d4aa" />
            </View>

            {results.results.slice(0, 3).map((result, idx) => (
              <TouchableOpacity
                key={idx}
                style={styles.resultItem}
                onPress={viewDetailedResults}
              >
                <View style={styles.resultRank}>
                  <Text style={styles.resultRankText}>#{idx + 1}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.resultName}>{result.species.name}</Text>
                  <Text style={styles.resultSci}>{result.species.scientificName}</Text>
                </View>
                <View style={styles.resultConf}>
                  <Text style={[styles.resultConfPct, { color: '#00d4aa' }]}>
                    {Math.round(result.confidence * 100)}%
                  </Text>
                  <Text style={styles.resultConfLabel}>{t('molecular.match')}</Text>
                </View>
              </TouchableOpacity>
            ))}

            <TouchableOpacity style={styles.viewBtn} onPress={viewDetailedResults}>
              <Text style={styles.viewBtnText}>{t('molecular.view_full')}</Text>
              <Ionicons name={dirIcon('arrow-forward')} size={16} color="#0a1628" />
            </TouchableOpacity>
          </View>
        )}

        <View style={{ height: 30 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0a1628' },
  scroll: { flex: 1 },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: { width: 40, height: 40, justifyContent: 'center' },
  title: { color: '#e8f4fd', fontSize: 20, fontWeight: '700', flex: 1, textAlign: 'center' },

  infoCard: {
    backgroundColor: '#0f2044',
    marginHorizontal: 16,
    marginVertical: 12,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#142954',
    alignItems: 'center',
  },
  infoTitle: { color: '#e8f4fd', fontSize: 16, fontWeight: '700', marginBottom: 6 },
  infoText: { color: '#8ab4d4', fontSize: 12, textAlign: 'center', lineHeight: 16 },

  tabBar: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginVertical: 12,
    backgroundColor: '#0f2044',
    borderRadius: 10,
    padding: 4,
    gap: 4,
  },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 7 },
  tabActive: { backgroundColor: '#142954' },
  tabLabel: { color: '#8ab4d4', fontSize: 12, fontWeight: '600' },
  tabLabelActive: { color: '#00d4aa' },

  content: { paddingHorizontal: 16, marginBottom: 16 },
  label: { color: '#e8f4fd', fontSize: 14, fontWeight: '600', marginBottom: 4 },
  hint: { color: '#8ab4d4', fontSize: 11, marginBottom: 10 },

  input: {
    backgroundColor: '#0f2044',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#142954',
    color: '#e8f4fd',
    padding: 12,
    fontSize: 11,
    fontFamily: 'monospace',
    minHeight: 120,
    maxHeight: 200,
    marginBottom: 10,
  },

  charCount: { flexDirection: 'row', justifyContent: 'flex-end', marginBottom: 12 },
  charCountText: { color: '#8ab4d4', fontSize: 10 },

  analyzeBtn: {
    backgroundColor: '#00d4aa',
    borderRadius: 10,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  analyzeBtnDisabled: { backgroundColor: '#4a7fa8', opacity: 0.6 },
  analyzeBtnText: { color: '#0a1628', fontSize: 14, fontWeight: '700' },

  methodCard: {
    backgroundColor: '#0f2044',
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#142954',
    flexDirection: 'row',
    alignItems: 'center',
  },
  methodName: { color: '#e8f4fd', fontSize: 13, fontWeight: '600' },
  methodStatus: { color: '#8ab4d4', fontSize: 11, marginTop: 2 },

  hybridInfo: { color: '#8ab4d4', fontSize: 11, marginVertical: 12, textAlign: 'center' },

  resultsCard: {
    backgroundColor: '#0f2044',
    marginHorizontal: 16,
    marginVertical: 12,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#142954',
  },
  resultsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  resultsMethod: { color: '#e8f4fd', fontSize: 14, fontWeight: '700' },
  resultsInput: { color: '#8ab4d4', fontSize: 11, marginTop: 2 },

  resultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#142954',
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
  },
  resultRank: {
    backgroundColor: '#0f2044',
    borderRadius: 6,
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  resultRankText: { color: '#00d4aa', fontWeight: '700', fontSize: 12 },
  resultName: { color: '#e8f4fd', fontSize: 13, fontWeight: '600' },
  resultSci: { color: '#8ab4d4', fontSize: 10, fontStyle: 'italic', marginTop: 2 },
  resultConf: { alignItems: 'flex-end' },
  resultConfPct: { fontSize: 14, fontWeight: '700' },
  resultConfLabel: { color: '#8ab4d4', fontSize: 9 },

  viewBtn: {
    backgroundColor: '#00d4aa',
    borderRadius: 10,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 8,
  },
  viewBtnText: { color: '#0a1628', fontSize: 13, fontWeight: '700' },
});
