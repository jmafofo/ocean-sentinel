import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Modal, FlatList, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LANGUAGES, getLanguage, t, dirIcon } from '../i18n';
import { useChangeLanguage } from '../i18n/LanguageContext';

const C = { bg: '#0a1628', card: '#0d1f3c', border: '#12305a', accent: '#00d4aa', text: '#e8f4fd', sub: '#8ab4d4' };

/** A button showing the current language; tapping it lists all languages in their own script. */
export default function LanguagePicker({ compact = false, style }) {
  const [open, setOpen] = useState(false);
  const changeLanguage = useChangeLanguage();
  const cur = LANGUAGES.find(l => l.code === getLanguage()) ?? LANGUAGES[0];
  return (
    <>
      <TouchableOpacity style={[compact ? s.compact : s.row, style]} onPress={() => setOpen(true)} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={t('language.choose')}>
        <Ionicons name="language-outline" size={compact ? 16 : 20} color={C.accent} />
        {!compact && <Text style={s.label}>{t('language.title')}</Text>}
        <Text style={s.value}>{cur.name}</Text>
        {!compact && <Ionicons name={dirIcon('chevron-forward')} size={16} color={C.sub} />}
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={s.backdrop}>
          <View style={s.sheet}>
            <Text style={s.sheetTitle}>{t('language.choose')}</Text>
            <FlatList
              data={LANGUAGES}
              keyExtractor={l => l.code}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={s.option}
                  onPress={async () => { setOpen(false); if (item.code !== cur.code) await changeLanguage(item.code); }}
                  activeOpacity={0.8}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={s.optionName}>{item.name}</Text>
                    {item.name !== item.english && <Text style={s.optionSub}>{item.english}</Text>}
                  </View>
                  {item.code === cur.code && <Ionicons name="checkmark-circle" size={22} color={C.accent} />}
                </TouchableOpacity>
              )}
            />
            <TouchableOpacity style={s.close} onPress={() => setOpen(false)}><Text style={s.closeText}>{t('common.close')}</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14 },
  compact: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: C.border },
  label: { color: C.text, fontSize: 15, fontWeight: '600', flex: 1, textAlign: 'left' },
  value: { color: C.sub, fontSize: 14 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: '80%' },
  sheetTitle: { color: C.text, fontSize: 18, fontWeight: '800', marginBottom: 12, textAlign: 'left' },
  option: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.border },
  optionName: { color: C.text, fontSize: 17, fontWeight: '600', textAlign: 'left' },
  optionSub: { color: C.sub, fontSize: 12, marginTop: 2, textAlign: 'left' },
  close: { alignItems: 'center', paddingVertical: 14, marginTop: 8 },
  closeText: { color: C.accent, fontSize: 15, fontWeight: '700' },
});
