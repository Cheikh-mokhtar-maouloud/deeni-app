// Animated splash screen. It starts exactly where the native splash (assets/splash-icon.png) ends,
// so there is no jump: same green, same notebook and pen, same size. Then the pen writes «ديني» and the name appears.
import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { AnimatedLogo } from './Logo';
import { C } from './ui';

export const SPLASH_LOGO_SIZE = 220;

export function AnimatedSplash({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const text = useRef(new Animated.Value(0)).current;
  const out = useRef(new Animated.Value(1)).current;
  const minTimeDone = useRef(false);
  const readyRef = useRef(ready);
  readyRef.current = ready;

  const finish = () => {
    Animated.timing(out, { toValue: 0, duration: 380, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(onDone);
  };

  useEffect(() => {
    void SplashScreen.hideAsync();
    const t = setTimeout(() => {
      minTimeDone.current = true;
      if (readyRef.current) finish();
    }, 2400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (ready && minTimeDone.current) finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, s.wrap, { opacity: out, transform: [{ scale: out.interpolate({ inputRange: [0, 1], outputRange: [1.08, 1] }) }] }]}>
      <AnimatedLogo size={SPLASH_LOGO_SIZE} bare intro={false} onWritten={() => Animated.timing(text, { toValue: 1, duration: 500, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start()} />
      {/* Under the logo, without moving it from where the native splash put it. */}
      <Animated.View style={[s.texts, { opacity: text, transform: [{ translateY: text.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }]}>
        <Animated.Text style={s.name}>ديني</Animated.Text>
        <Animated.Text style={s.tag}>دفتر الديون بصوتك</Animated.Text>
      </Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { backgroundColor: C.green, alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  texts: { position: 'absolute', top: '50%', marginTop: SPLASH_LOGO_SIZE / 2 - 10, alignItems: 'center' },
  name: { color: '#fff', fontSize: 40, fontWeight: '800' },
  tag: { color: '#ccfbf1', fontSize: 16, marginTop: 6 },
});
