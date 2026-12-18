// The animated logo: an open notebook and a gold pen that writes «ديني» from right to left.
// Layers are PNGs rendered from the same drawing as the app icon (assets/brand), in a 200-unit design space.
import { useEffect, useRef } from 'react';
import { Animated, Easing, Image, View } from 'react-native';

const BG = require('../assets/brand/bg.png');
const BOOK = require('../assets/brand/book.png');
const INK = require('../assets/brand/ink.png');
const PEN = require('../assets/brand/pen.png');

// Where the written word sits (measured from the drawing), and the pen image's own frame.
const WORD = { x: 92.8, y: 70.4, w: 63.2, h: 50.5, tipY: 100.7 };
const PEN_BOX = { x: -10, y: -78, w: 44, h: 80 }; // the pen tip is at (0,0) of this box

type Props = {
  size: number;
  bare?: boolean;     // no green background (used on the splash screen)
  animate?: boolean;  // false = the finished logo, still
  loop?: boolean;     // write again every few seconds
  intro?: boolean;    // false = the notebook is already there (continues the native splash)
  onWritten?: () => void;
};

export function AnimatedLogo({ size, bare = false, animate = true, loop = false, intro = true, onWritten }: Props) {
  const u = size / 200; // pixels per design unit
  const book = useRef(new Animated.Value(animate && intro ? 0 : 1)).current;
  const write = useRef(new Animated.Value(animate ? 0 : 1)).current;

  useEffect(() => {
    if (!animate) return;
    let stopped = false;
    const writeOnce = () =>
      Animated.timing(write, { toValue: 1, duration: 1400, easing: Easing.bezier(0.45, 0.05, 0.55, 0.95), useNativeDriver: false });
    const run = () => {
      if (stopped) return;
      write.setValue(0);
      writeOnce().start(({ finished }) => {
        if (!finished || stopped) return;
        onWritten?.();
        if (loop) setTimeout(run, 2600);
      });
    };
    if (intro) Animated.spring(book, { toValue: 1, friction: 7, tension: 70, useNativeDriver: false }).start();
    const t = setTimeout(run, intro ? 350 : 150);
    return () => { stopped = true; clearTimeout(t); write.stopAnimation(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animate, loop]);

  const rightEdge = (WORD.x + WORD.w) * u;
  const revealed = write.interpolate({ inputRange: [0, 1], outputRange: [0, WORD.w * u] });
  // The pen tip follows the edge of the writing, with a small up and down like a real hand.
  const penX = write.interpolate({ inputRange: [0, 1], outputRange: [rightEdge, (WORD.x + 1) * u] });
  const penY = write.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [-3 * u, 0, 2 * u, -2 * u, 0] });
  const full = { position: 'absolute' as const, left: 0, top: 0, width: size, height: size };

  return (
    <Animated.View style={{ width: size, height: size, transform: [{ scale: book.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }], opacity: book }}>
      {!bare ? <Image source={BG} style={full} /> : null}
      <Image source={BOOK} style={full} />

      {/* the word, revealed from right to left */}
      <Animated.View style={{ position: 'absolute', top: 0, height: size, right: size - rightEdge, width: revealed, overflow: 'hidden' }}>
        <Image source={INK} style={{ position: 'absolute', top: 0, right: -(size - rightEdge), width: size, height: size }} />
      </Animated.View>

      {/* the pen */}
      <Animated.Image
        source={PEN}
        style={{
          position: 'absolute',
          width: PEN_BOX.w * u,
          height: PEN_BOX.h * u,
          left: PEN_BOX.x * u,
          top: (WORD.tipY + PEN_BOX.y) * u,
          transform: [{ translateX: penX }, { translateY: penY }],
        }}
      />
    </Animated.View>
  );
}

// Kept for screens that only need the still logo.
export function StaticLogo({ size }: { size: number }) {
  return (
    <View style={{ width: size, height: size }}>
      <AnimatedLogo size={size} animate={false} />
    </View>
  );
}
