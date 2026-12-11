/**
 * App languages. English is the source; other languages live in ./<code>.json
 * with the same keys. A missing key falls back to English, so the app never
 * shows a blank. Call t() during render (never at module level) so a language
 * change, which remounts the app, picks up the new words.
 */
import { I18nManager } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Updates from 'expo-updates';
import en from './en';
import ar from './ar.json';
import hi from './hi.json';
import ur from './ur.json';
import ml from './ml.json';
import bn from './bn.json';
import ta from './ta.json';
import tl from './tl.json';
import ru from './ru.json';
import zh from './zh.json';
import fa from './fa.json';

export const LANGUAGES = [
  { code: 'en', name: 'English', english: 'English' },
  { code: 'ar', name: 'العربية', english: 'Arabic', rtl: true },
  { code: 'hi', name: 'हिन्दी', english: 'Hindi' },
  { code: 'ur', name: 'اردو', english: 'Urdu', rtl: true },
  { code: 'ml', name: 'മലയാളം', english: 'Malayalam' },
  { code: 'bn', name: 'বাংলা', english: 'Bengali' },
  { code: 'ta', name: 'தமிழ்', english: 'Tamil' },
  { code: 'tl', name: 'Filipino', english: 'Filipino' },
  { code: 'ru', name: 'Русский', english: 'Russian' },
  { code: 'zh', name: '中文', english: 'Chinese' },
  { code: 'fa', name: 'فارسی', english: 'Persian', rtl: true },
];

const DICTS = { en, ar, hi, ur, ml, bn, ta, tl, ru, zh, fa };
const KEY = 'os.language';
let current = 'en';

export const getLanguage = () => current;
export const isRTL = () => !!LANGUAGES.find(l => l.code === current)?.rtl;

/** t('home.greeting', { name: 'Sam' }) → the phrase in the chosen language, {name} filled in. */
export function t(key, vars) {
  const s = DICTS[current]?.[key] ?? en[key] ?? key;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m)) : s;
}

function deviceLanguage() {
  try {
    const tag = Intl.DateTimeFormat().resolvedOptions().locale || 'en';
    const code = tag.toLowerCase().startsWith('fil') ? 'tl' : tag.slice(0, 2).toLowerCase();
    return DICTS[code] ? code : 'en';
  } catch { return 'en'; }
}

/** Run once at startup, before the first screen draws. */
export async function loadLanguage() {
  let saved = null;
  try { saved = await AsyncStorage.getItem(KEY); } catch {}
  current = saved && DICTS[saved] ? saved : deviceLanguage();
  if (I18nManager.isRTL !== isRTL()) {
    I18nManager.allowRTL(isRTL());
    I18nManager.forceRTL(isRTL());
  }
  return current;
}

/** Save the choice. Returns true if the app is restarting to flip the layout direction. */
export async function setLanguage(code) {
  if (!DICTS[code]) return false;
  current = code;
  try { await AsyncStorage.setItem(KEY, code); } catch {}
  const rtl = isRTL();
  if (I18nManager.isRTL !== rtl) {
    I18nManager.allowRTL(rtl);
    I18nManager.forceRTL(rtl);
    try { await Updates.reloadAsync(); return true; } catch { /* development build: applies on next launch */ }
  }
  return false;
}

const MIRROR = { 'chevron-forward': 'chevron-back', 'chevron-back': 'chevron-forward', 'arrow-forward': 'arrow-back', 'arrow-back': 'arrow-forward' };
/** Direction icons point the other way in right-to-left languages. */
export const dirIcon = (name) => (isRTL() && MIRROR[name]) || name;
