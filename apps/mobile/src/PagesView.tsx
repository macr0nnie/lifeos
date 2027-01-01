import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, KeyboardAvoidingView, Linking, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { whereToOpen } from './pageLinks';

export interface Pages { reload(): void; signOut(): Promise<void> }
const SIGN_OUT = `fetch('/api/v1/auth/logout',{method:'POST'}).then(r=>r.ok||r.status===401,()=>false).then(ok=>window.ReactNativeWebView.postMessage(ok?'signed-out':'failed'));true;`;

/** Every page of the website, from the paired server. It keeps its own sign-in: the phone's sync token cannot open these pages. */
export function PagesView({ ref, origin, visible, onReady, onFail }: { ref: React.Ref<Pages>; origin: string; visible: boolean; onReady: () => void; onFail: () => void }) {
  const web = useRef<WebView<object>>(null), failed = useRef(false), answer = useRef<(ok: boolean) => void>(undefined);
  const [copy, setCopy] = useState(0), [canGoBack, setCanGoBack] = useState(false), [signingIn, setSigningIn] = useState(false);
  const reload = () => { failed.current = false; setCopy(n => n + 1); };
  const fail = () => { failed.current = true; onFail(); };
  useImperativeHandle(ref, () => ({
    reload,
    signOut: () => new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => answer.current?.(false), 12_000);
      answer.current = ok => { clearTimeout(timer); answer.current = undefined; if (ok) resolve(); else reject(new Error('Could not sign out of the website')); };
      web.current?.injectJavaScript(SIGN_OUT);
    }),
  }));
  useEffect(() => {
    if (!visible || !canGoBack) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { web.current?.goBack(); return true; });
    return () => back.remove();
  }, [visible, canGoBack]);
  const open = (url: string) => {
    const where = whereToOpen(url, origin);
    if (where === 'outside') void Linking.openURL(url).catch(() => {});
    return where === 'here';
  };
  return <KeyboardAvoidingView behavior="padding" style={visible ? styles.fill : styles.hidden}>
    {signingIn && <Text style={styles.hint}>Sign in here once with your username and password. Passkeys don’t work inside the app; you can add a password on the website under Your account.</Text>}
    <WebView<object> key={copy} ref={web} source={{ uri: origin }} style={styles.web} originWhitelist={['*']} startInLoadingState
      renderLoading={() => <View style={styles.loading}><ActivityIndicator color="#cba6f7" /></View>} renderError={() => <View style={styles.loading} />}
      onShouldStartLoadWithRequest={r => open(r.url) || r.url === 'about:blank'}
      onOpenWindow={e => { const url = e.nativeEvent.targetUrl; if (open(url)) web.current?.injectJavaScript(`location.assign(${JSON.stringify(url)});true;`); }}
      onNavigationStateChange={s => { setCanGoBack(s.canGoBack); setSigningIn(s.url.startsWith(origin + '/login')); }}
      onMessage={e => answer.current?.(e.nativeEvent.data === 'signed-out')}
      onLoadEnd={() => { if (!failed.current) onReady(); }} onError={fail} onHttpError={e => { if (e.nativeEvent.statusCode >= 500) fail(); }}
      onRenderProcessGone={reload} />
  </KeyboardAvoidingView>;
}
const styles = StyleSheet.create({ fill: { flex: 1 }, hidden: { display: 'none' }, web: { flex: 1, backgroundColor: '#1e1e2e' }, loading: { ...StyleSheet.absoluteFill, backgroundColor: '#1e1e2e', justifyContent: 'center' }, hint: { color: '#a6adc8', fontSize: 13, lineHeight: 19, paddingHorizontal: 18, paddingVertical: 10 } });
