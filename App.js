import React, { useState, useEffect } from 'react';
import { View, Text, ActivityIndicator, StyleSheet, TouchableOpacity } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import ErrorBoundary from './src/components/ErrorBoundary';
import { installCrashReporter, reportLastCrash, setScreenSource } from './src/services/crashReport';
import { loadLanguage, setLanguage } from './src/i18n';
import { LanguageContext } from './src/i18n/LanguageContext';
import AppNavigator, { navigationRef } from './src/navigation/AppNavigator';
import { findSpotByKey } from './src/services/spots';
import LoginScreen from './src/screens/LoginScreen';
import { isLoggedIn, logout } from './src/services/auth';
import {
  registerForPushNotificationsAsync,
  addNotificationReceivedListener,
  addNotificationResponseReceivedListener,
  unregisterPushNotificationsAsync,
} from './src/services/pushNotifications';


// Record an error that closes the app, with the screen that was open.
installCrashReporter();
setScreenSource(() => (navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined));

export default function App() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [loggedIn, setLoggedIn] = useState(false);
  // Changing the language bumps this key, which redraws every screen in the new language.
  const [langKey, setLangKey] = useState(0);
  const changeLanguage = async (code) => {
    const restarting = await setLanguage(code);
    if (!restarting) setLangKey(k => k + 1);
  };

  // Check auth on launch + register for push notifications
  useEffect(() => {
    let mounted = true;
    // If the app closed on an error last time, send it and show it once.
    setTimeout(() => { reportLastCrash().catch(() => {}); }, 2500);
    (async () => {
      try { await loadLanguage(); } catch {}
      try {
        const ok = await isLoggedIn();
        if (mounted) setLoggedIn(ok);
      } catch (err) {
        console.warn('[App] Auth check failed:', err.message);
      } finally {
        if (mounted) setCheckingAuth(false);
      }
    })();

    // Register for push notifications (works even if not logged in)
    registerForPushNotificationsAsync().catch(console.error);

    // Listen for notifications while app is in foreground
    const notificationListener = addNotificationReceivedListener(notification => {
      console.log('[Push] Received:', notification);
    });

    // Listen for notification taps
    const responseListener = addNotificationResponseReceivedListener(response => {
      const data = response.notification.request.content.data;
      // A "go fishing" alert opens its spot when the app knows it.
      // A chat message opens that chat.
      if ((data?.type === 'connection_request' || data?.type === 'connection_accepted') && navigationRef.isReady()) {
        navigationRef.navigate('Community', { screen: 'Messages' });
        return;
      }
      // A club invitation opens the club, where it can be accepted.
      if (data?.type === 'club_invite' && typeof data.link === 'string' && navigationRef.isReady()) {
        const slug = data.link.split('/').filter(Boolean).pop();
        if (slug) navigationRef.navigate('Community', { screen: 'ClubDetail', params: { slug } });
        return;
      }
      if (data?.type === 'new_message' && data.conversationId && navigationRef.isReady()) {
        navigationRef.navigate('Community', { screen: 'Chat', params: { id: data.conversationId, title: '' } });
        return;
      }
      if (data?.type !== 'go_fishing') return;
      findSpotByKey(data.spot).then(spot => {
        if (spot && navigationRef.isReady()) {
          navigationRef.navigate('Spots', { screen: 'SpotDetail', params: { spot } });
        }
      }).catch(() => {});
    });

    return () => {
      mounted = false;
      notificationListener.remove();
      responseListener.remove();
    };
  }, []);

  // Re-register push token after login (so backend knows which user owns the token)
  useEffect(() => {
    if (loggedIn) {
      registerForPushNotificationsAsync().catch(console.error);
    }
  }, [loggedIn]);

  const handleForceLogout = async () => {
    await unregisterPushNotificationsAsync();
    await logout();
    setLoggedIn(false);
  };

  if (checkingAuth) {
    return (
      <View style={styles.splash}>
        <ActivityIndicator color="#00d4aa" size="large" />
        <Text style={styles.splashText}>Ocean Sentinel</Text>
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ErrorBoundary>
          <LanguageContext.Provider value={{ changeLanguage }}>
            {loggedIn ? (
              <AppNavigator key={langKey} onLogout={handleForceLogout} />
            ) : (
              <LoginScreen key={langKey} onLogin={() => setLoggedIn(true)} />
            )}
          </LanguageContext.Provider>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: '#0a1628',
    justifyContent: 'center',
    alignItems: 'center',
  },
  splashText: {
    color: '#e8f4fd',
    fontSize: 18,
    fontWeight: '800',
    marginTop: 16,
    letterSpacing: 1,
  },
});
