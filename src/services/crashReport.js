/**
 * Remembers the error that closed the app, and on the next launch sends it
 * to uaeangler.com (server log only) and shows it, so a crash on someone's
 * phone can be found and fixed. Install once, before the app renders.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, Alert } from 'react-native';
import * as Updates from 'expo-updates';
import * as Application from 'expo-application';
import { API_BASE } from '../config';
import { getToken } from './auth';
import { t } from '../i18n';

const KEY = 'last-crash-v1';
let currentScreen = () => undefined;

/** Lets the report say which screen was open. */
export function setScreenSource(fn) { currentScreen = fn; }

function record(error, fatal) {
  const entry = {
    message: String(error?.message ?? error).slice(0, 500),
    stack: String(error?.stack ?? '').slice(0, 2000),
    screen: (() => { try { return currentScreen(); } catch { return undefined; } })(),
    fatal: !!fatal,
    platform: `${Platform.OS} ${Platform.Version}`,
    version: Application.nativeApplicationVersion,
    update: Updates.updateId ?? 'embedded',
    at: new Date().toISOString(),
  };
  return AsyncStorage.setItem(KEY, JSON.stringify(entry)).catch(() => {});
}

export function installCrashReporter() {
  const EU = global.ErrorUtils;
  if (!EU?.setGlobalHandler) return;
  const previous = EU.getGlobalHandler();
  EU.setGlobalHandler((error, fatal) => {
    if (!fatal) { record(error, false); previous?.(error, fatal); return; }
    // Save first (briefly), then let React Native close the app as usual.
    let done = false;
    const finish = () => { if (!done) { done = true; previous?.(error, fatal); } };
    record(error, true).then(finish);
    setTimeout(finish, 400);
  });
}

/** For the error boundary: errors it caught while drawing a screen. */
export const recordCaught = (error) => record(error, false);

/** On launch: send and show the last crash, once. */
export async function reportLastCrash() {
  let entry;
  try { entry = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null'); } catch { entry = null; }
  if (!entry) return;
  await AsyncStorage.removeItem(KEY).catch(() => {});
  try {
    const token = await getToken().catch(() => null);
    await fetch(`${API_BASE}/api/app-errors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(entry),
    });
  } catch { /* offline: the message below is still shown */ }
  if (entry.fatal) Alert.alert(t('error.title'), `${entry.message}${entry.screen ? `\n\n(${entry.screen})` : ''}`);
}
