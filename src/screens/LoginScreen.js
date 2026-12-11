import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ActivityIndicator, KeyboardAvoidingView, Platform, Alert, ScrollView, Linking, Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { login, signup, resendConfirmationEmail, loginWithGoogle } from '../services/auth';
import { t } from '../i18n';
import LanguagePicker from '../components/LanguagePicker';

export default function LoginScreen({ onLogin }) {
  const [mode, setMode]                   = useState('signin'); // 'signin' | 'signup' | 'confirm'
  const [email, setEmail]                 = useState('');
  const [password, setPassword]           = useState('');
  const [displayName, setDisplayName]     = useState('');
  const [loading, setLoading]             = useState(false);
  const [showPass, setShowPass]           = useState(false);
  const [confirmEmail, setConfirmEmail]   = useState(''); // Email awaiting confirmation

  // ── Google Sign-In ─────────────────────────────────────────────────
  const handleGoogleSignIn = async () => {
    setLoading(true);
    try {
      await loginWithGoogle();
      onLogin();
    } catch (err) {
      if (err.message !== 'Sign in cancelled') {
        Alert.alert(t('login.google_failed'), err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  // ── Sign In ────────────────────────────────────────────────────────
  const handleSignIn = async () => {
    if (!email.trim() || !password) {
      Alert.alert(t('login.required_fields'), t('login.enter_email_password'));
      return;
    }
    setLoading(true);
    try {
      await login(email.trim().toLowerCase(), password);
      onLogin();
    } catch (err) {
      Alert.alert(t('login.sign_in_failed'), err.message);
    } finally {
      setLoading(false);
    }
  };

  // ── Sign Up ────────────────────────────────────────────────────────
  const handleSignUp = async () => {
    if (!email.trim() || !password || !displayName.trim()) {
      Alert.alert(t('login.required_fields'), t('login.fill_all_fields'));
      return;
    }

    if (password.length < 8) {
      Alert.alert(t('login.password_short_title'), t('login.password_short'));
      return;
    }

    setLoading(true);
    try {
      const result = await signup(email.trim().toLowerCase(), password, displayName.trim());

      if (result.requiresEmailConfirmation) {
        setConfirmEmail(email.trim().toLowerCase());
        setMode('confirm');
        Alert.alert(
          t('login.confirm_email_title'),
          t('login.confirm_email_sent', { email })
        );
      } else {
        onLogin();
      }
    } catch (err) {
      Alert.alert(t('login.sign_up_failed'), err.message);
    } finally {
      setLoading(false);
    }
  };

  // ── Resend Confirmation Email ──────────────────────────────────────
  const handleResendConfirmation = async () => {
    if (!confirmEmail) {
      Alert.alert(t('common.error'), t('login.no_email_to_resend'));
      return;
    }

    setLoading(true);
    try {
      await resendConfirmationEmail(confirmEmail);
      Alert.alert(t('login.email_sent'), t('login.confirmation_resent', { email: confirmEmail }));
    } catch (err) {
      Alert.alert(t('login.resend_failed'), err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.inner}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <LanguagePicker compact style={{ marginBottom: 16 }} />

          {/* Logo */}
          <View style={styles.logoRow}>
            <Image source={require('../../assets/icon.png')} style={styles.logoIcon} />
            <Text style={styles.logoText}>Ocean Sentinel</Text>
          </View>
          <Text style={styles.tagline}>{t('login.tagline')}</Text>

          {mode !== 'confirm' ? (
            // ── Sign In / Sign Up Form ──────────────────────────────────
            <View style={styles.card}>
              <Text style={styles.heading}>
                {mode === 'signin' ? t('login.welcome_back') : t('login.create_account')}
              </Text>
              <Text style={styles.sub}>
                {mode === 'signin'
                  ? t('login.signin_sub')
                  : t('login.signup_sub')}
              </Text>

              {/* Google Sign-In */}
              <TouchableOpacity
                style={styles.googleBtn}
                onPress={handleGoogleSignIn}
                disabled={loading}
                activeOpacity={0.85}
              >
                <Ionicons name="logo-google" size={18} color="#fff" />
                <Text style={styles.googleBtnText}>
                  {t('login.continue_google')}
                </Text>
              </TouchableOpacity>

              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>{t('login.or')}</Text>
                <View style={styles.dividerLine} />
              </View>

              {/* Display Name (Sign Up only) */}
              {mode === 'signup' && (
                <View style={styles.inputWrap}>
                  <Ionicons name="person-outline" size={18} color="#4a7fa8" style={styles.inputIcon} />
                  <TextInput
                    style={styles.input}
                    value={displayName}
                    onChangeText={setDisplayName}
                    placeholder={t('login.display_name')}
                    placeholderTextColor="#4a7fa8"
                    autoCapitalize="words"
                  />
                </View>
              )}

              {/* Email */}
              <View style={styles.inputWrap}>
                <Ionicons name="mail-outline" size={18} color="#4a7fa8" style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  placeholder={t('login.email')}
                  placeholderTextColor="#4a7fa8"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!loading}
                />
              </View>

              {/* Password */}
              <View style={styles.inputWrap}>
                <Ionicons name="lock-closed-outline" size={18} color="#4a7fa8" style={styles.inputIcon} />
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={password}
                  onChangeText={setPassword}
                  placeholder={mode === 'signin' ? t('login.password') : t('login.password_min')}
                  placeholderTextColor="#4a7fa8"
                  secureTextEntry={!showPass}
                  autoCapitalize="none"
                  editable={!loading}
                />
                <TouchableOpacity onPress={() => setShowPass(v => !v)} style={styles.eyeBtn}>
                  <Ionicons name={showPass ? 'eye-off-outline' : 'eye-outline'} size={18} color="#4a7fa8" />
                </TouchableOpacity>
              </View>

              {mode === 'signin' && (
                <TouchableOpacity
                  onPress={() => Linking.openURL('https://uaeangler.com/forgot-password')}
                  style={styles.forgotBtn}
                  accessibilityRole="link"
                >
                  <Text style={styles.forgotText}>{t('login.forgot_password')}</Text>
                </TouchableOpacity>
              )}

              {/* Main Button */}
              <TouchableOpacity
                style={[styles.btn, loading && styles.btnDisabled]}
                onPress={mode === 'signin' ? handleSignIn : handleSignUp}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#0a1628" size="small" />
                ) : (
                  <Text style={styles.btnText}>{mode === 'signin' ? t('login.sign_in') : t('login.create_account')}</Text>
                )}
              </TouchableOpacity>

              {/* Toggle Mode */}
              <Text style={styles.togglePrompt}>
                {mode === 'signin' ? t('login.no_account') : t('login.have_account')}{' '}
                <Text
                  style={styles.toggleLink}
                  onPress={() => {
                    setMode(mode === 'signin' ? 'signup' : 'signin');
                    setEmail('');
                    setPassword('');
                    setDisplayName('');
                  }}
                >
                  {mode === 'signin' ? t('login.sign_up') : t('login.sign_in')}
                </Text>
              </Text>
            </View>
          ) : (
            // ── Email Confirmation Form ─────────────────────────────────
            <View style={styles.card}>
              <View style={styles.confirmHeader}>
                <Ionicons name="mail-unread-outline" size={48} color="#00d4aa" />
              </View>
              <Text style={styles.heading}>{t('login.check_email')}</Text>
              <Text style={styles.sub}>
                {t('login.sent_link_to')}
              </Text>
              <Text style={styles.confirmEmailDisplay}>{confirmEmail}</Text>

              {/* Instructions */}
              <View style={styles.instructions}>
                <View style={styles.instructionRow}>
                  <Text style={styles.instructionNum}>1</Text>
                  <Text style={styles.instructionText}>{t('login.step_open_email')}</Text>
                </View>
                <View style={styles.instructionRow}>
                  <Text style={styles.instructionNum}>2</Text>
                  <Text style={styles.instructionText}>{t('login.step_click_link')}</Text>
                </View>
                <View style={styles.instructionRow}>
                  <Text style={styles.instructionNum}>3</Text>
                  <Text style={styles.instructionText}>{t('login.step_return')}</Text>
                </View>
              </View>

              {/* Resend Button */}
              <TouchableOpacity
                style={[styles.btn, styles.btnSecondary, loading && styles.btnDisabled]}
                onPress={handleResendConfirmation}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#00d4aa" size="small" />
                ) : (
                  <>
                    <Ionicons name="send-outline" size={16} color="#00d4aa" style={{ marginRight: 8 }} />
                    <Text style={styles.btnSecondaryText}>{t('login.resend_email')}</Text>
                  </>
                )}
              </TouchableOpacity>

              {/* Back to Sign In */}
              <TouchableOpacity
                onPress={() => {
                  setMode('signin');
                  setEmail('');
                  setPassword('');
                  setConfirmEmail('');
                }}
                style={styles.backBtn}
              >
                <Ionicons name="arrow-back-outline" size={16} color="#00d4aa" style={{ marginRight: 6 }} />
                <Text style={styles.backBtnText}>{t('login.back_to_sign_in')}</Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={{ height: 20 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:          { flex: 1, backgroundColor: '#0a1628' },
  inner:         { flex: 1, padding: 0 },
  scroll:        { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 16 },

  logoRow:       { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 6 },
  logoText:      { color: '#e8f4fd', fontSize: 28, fontWeight: '800' },
  logoIcon:      { width: 44, height: 44, borderRadius: 10 },
  forgotBtn:     { alignSelf: 'flex-end', paddingVertical: 8, marginTop: -4, marginBottom: 6 },
  forgotText:    { color: '#00d4aa', fontSize: 13, fontWeight: '600' },
  tagline:       { color: '#8ab4d4', fontSize: 13, textAlign: 'center', marginBottom: 36 },

  card: {
    backgroundColor: '#0f2044',
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: '#142954',
  },
  heading:       { color: '#e8f4fd', fontSize: 22, fontWeight: '800', marginBottom: 4 },
  sub:           { color: '#8ab4d4', fontSize: 13, marginBottom: 24 },

  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4285F4',
    borderRadius: 12,
    height: 52,
    gap: 10,
    marginBottom: 20,
  },
  googleBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },

  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
    gap: 12,
  },
  dividerLine: { flex: 1, height: 1, backgroundColor: '#1e3a6e' },
  dividerText: { color: '#4a7fa8', fontSize: 12, fontWeight: '600' },

  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#142954',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1e3a6e',
    paddingHorizontal: 14,
    marginBottom: 14,
    height: 52,
  },
  inputIcon:     { marginRight: 10 },
  input:         { flex: 1, color: '#e8f4fd', fontSize: 15 },
  eyeBtn:        { padding: 4 },

  btn: {
    backgroundColor: '#00d4aa',
    borderRadius: 12,
    height: 52,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 6,
    flexDirection: 'row',
  },
  btnDisabled:   { backgroundColor: '#00937a' },
  btnText:       { color: '#0a1628', fontSize: 16, fontWeight: '800' },
  btnSecondary: {
    backgroundColor: 'transparent',
    borderWidth: 2,
    borderColor: '#00d4aa',
    marginTop: 14,
  },
  btnSecondaryText: { color: '#00d4aa', fontSize: 16, fontWeight: '700' },

  togglePrompt:  { color: '#8ab4d4', fontSize: 13, textAlign: 'center', marginTop: 18 },
  toggleLink:    { color: '#00d4aa', fontWeight: '700' },

  confirmHeader: {
    alignItems: 'center',
    marginBottom: 24,
    paddingVertical: 12,
  },
  confirmEmailDisplay: {
    color: '#00d4aa',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 28,
    backgroundColor: '#142954',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1e3a6e',
  },

  instructions: {
    marginBottom: 24,
    gap: 12,
  },
  instructionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  instructionNum: {
    color: '#00d4aa',
    fontSize: 16,
    fontWeight: '800',
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#00d4aa',
    textAlign: 'center',
    lineHeight: 20,
  },
  instructionText: {
    color: '#e8f4fd',
    fontSize: 14,
    flex: 1,
    lineHeight: 20,
  },

  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  backBtnText: {
    color: '#00d4aa',
    fontSize: 14,
    fontWeight: '600',
  },
});
