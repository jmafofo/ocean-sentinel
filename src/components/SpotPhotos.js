/**
 * Community photos of a fishing spot, and a way to add one.
 * Photos go to uaeangler.com for a quick review before anyone sees them.
 */
import React, { useEffect, useState } from 'react';
import {
  View, Text, Image, ScrollView, TouchableOpacity, Modal, TextInput,
  StyleSheet, Alert, ActivityIndicator, KeyboardAvoidingView, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { isLoggedIn } from '../services/auth';
import { fetchSpotPhotos, uploadSpotPhoto } from '../services/api';
import { t } from '../i18n';

const C = {
  surface: '#0a1628', card: '#0d1f3c', border: '#12305a', accent: '#00d4aa',
  text: '#ddeeff', sub: '#6a9fc0', bg: '#050e1f',
};

export default function SpotPhotos({ spot }) {
  const [photos, setPhotos] = useState([]);
  const [picked, setPicked] = useState(null);   // local uri waiting for a caption
  const [caption, setCaption] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let live = true;
    fetchSpotPhotos(spot.id).then(p => { if (live) setPhotos(p); });
    return () => { live = false; };
  }, [spot.id]);

  const pick = async (fromCamera) => {
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== 'granted') {
      Alert.alert(t('camera.permission_required'), fromCamera ? t('spotPhotos.camera_permission') : t('camera.gallery_permission'));
      return;
    }
    const opts = { mediaTypes: ['images'], quality: 0.85 };
    const result = fromCamera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (!result.canceled && result.assets?.[0]?.uri) {
      setCaption('');
      setPicked(result.assets[0].uri);
    }
  };

  const start = async () => {
    const ok = await isLoggedIn().catch(() => false);
    if (!ok) { Alert.alert(t('spotPhotos.sign_in_title'), t('spotPhotos.sign_in_text')); return; }
    Alert.alert(t('spotPhotos.add'), t('spotPhotos.choose_source'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('spotPhotos.from_library'), onPress: () => pick(false) },
      { text: t('spotPhotos.take_photo'), onPress: () => pick(true) },
    ]);
  };

  const send = async () => {
    if (!picked) return;
    setSending(true);
    try {
      // Where the photo was taken, only if location access was already given.
      let location = null;
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.status === 'granted') {
          const pos = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60 * 1000 });
          if (pos?.coords) location = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
        }
      } catch {}
      await uploadSpotPhoto({ uri: picked, spot, caption, location });
      setPicked(null);
      Alert.alert(t('spotPhotos.thanks_title'), t('spotPhotos.thanks_text'));
    } catch (e) {
      Alert.alert(t('spotPhotos.failed'), e.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={s.card}>
      <Text style={s.title}>◆ {t('spotPhotos.title')}</Text>

      {photos.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
          {photos.map(p => (
            <View key={p.id} style={s.photoWrap}>
              <Image source={{ uri: p.url }} style={s.photo} />
              {!!p.caption && <Text style={s.caption} numberOfLines={2}>{p.caption}</Text>}
              {!!p.username && <Text style={s.credit} numberOfLines={1}>{t('spotPhotos.photo_by', { name: p.username })}</Text>}
            </View>
          ))}
        </ScrollView>
      ) : (
        <Text style={s.empty}>{t('spotPhotos.empty')}</Text>
      )}

      <TouchableOpacity style={s.addBtn} onPress={start} activeOpacity={0.85}>
        <Ionicons name="camera-outline" size={17} color={C.accent} style={{ marginEnd: 8 }} />
        <Text style={s.addText}>{t('spotPhotos.add')}</Text>
      </TouchableOpacity>

      <Modal visible={!!picked} transparent animationType="fade" onRequestClose={() => !sending && setPicked(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.backdrop}>
          <View style={s.sheet}>
            <Text style={s.sheetTitle}>{t('spotPhotos.add')}</Text>
            {picked && <Image source={{ uri: picked }} style={s.preview} />}
            <TextInput
              value={caption}
              onChangeText={setCaption}
              placeholder={t('spotPhotos.caption_placeholder')}
              placeholderTextColor={C.sub}
              style={s.input}
              maxLength={140}
            />
            <Text style={s.hint}>{t('spotPhotos.review_hint')}</Text>
            <View style={s.row}>
              <TouchableOpacity style={s.secondary} onPress={() => setPicked(null)} disabled={sending}>
                <Text style={s.secondaryText}>{t('common.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.primary} onPress={send} disabled={sending}>
                {sending ? <ActivityIndicator color={C.bg} size="small" /> : <Text style={s.primaryText}>{t('spotPhotos.send')}</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 14, marginHorizontal: 16, marginTop: 12, padding: 16, borderWidth: 1, borderColor: C.border },
  title: { color: C.accent, fontSize: 10, fontWeight: '700', letterSpacing: 2, marginBottom: 10, textAlign: 'auto' },
  photoWrap: { width: 200 },
  photo: { width: 200, height: 140, borderRadius: 10, backgroundColor: C.surface },
  caption: { color: C.text, fontSize: 12, marginTop: 6, textAlign: 'auto' },
  credit: { color: C.sub, fontSize: 11, marginTop: 2, textAlign: 'auto' },
  empty: { color: C.sub, fontSize: 13, lineHeight: 19, textAlign: 'auto' },
  addBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.accent, borderRadius: 12, paddingVertical: 11, marginTop: 14 },
  addText: { color: C.accent, fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  backdrop: { flex: 1, backgroundColor: '#000a', justifyContent: 'center', padding: 20 },
  sheet: { backgroundColor: C.card, borderRadius: 16, padding: 18, borderWidth: 1, borderColor: C.border },
  sheetTitle: { color: C.text, fontSize: 16, fontWeight: '800', marginBottom: 12, textAlign: 'auto' },
  preview: { width: '100%', height: 190, borderRadius: 10, backgroundColor: C.surface },
  input: { marginTop: 12, borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: C.text, backgroundColor: C.surface },
  hint: { color: C.sub, fontSize: 11, lineHeight: 16, marginTop: 8, textAlign: 'auto' },
  row: { flexDirection: 'row', gap: 10, marginTop: 14 },
  secondary: { flex: 1, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  secondaryText: { color: C.sub, fontWeight: '700' },
  primary: { flex: 1, backgroundColor: C.accent, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  primaryText: { color: C.bg, fontWeight: '800' },
});
