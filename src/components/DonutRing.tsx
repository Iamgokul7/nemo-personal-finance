import { DetailContext } from './SharedSurface';
import { useContext, useEffect, useState } from 'react';
import { Animated, Easing, View, type ViewStyle } from 'react-native';
import { useMotionValue, useReducedMotion } from '@/motion';

export type RingSegment = { key: string; fraction: number; color: string; selected?: boolean };

function useFraction(target: number) {
  const reduced = useReducedMotion();
  const detail = useContext(DetailContext);
  const [value] = useState(() => new Animated.Value(detail ? target : 0));
  useEffect(() => {
    if (reduced) { value.setValue(target); return; }
    const animation = Animated.timing(value, { toValue: target, duration: 400, easing: Easing.inOut(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [target, reduced, value]);
  return value;
}

type Node = ReturnType<typeof Animated.add> | ReturnType<typeof Animated.subtract>;
function degrees(value: Node, start: number, end: number) {
  return value.interpolate({ inputRange: [0, 1], outputRange: [`${start}deg`, `${end}deg`] });
}

// Two clipped semicircles form each sector. Only rotations animate on the native driver.
function Sector({ start, end, color, size, selected }: { selected?: boolean; start: number; end: number; color: string; size: number }) {
  const opacity = useMotionValue(selected === false ? 0.68 : 1);
  const a = useFraction(start);
  const b = useFraction(end);
  const half = Animated.multiply(Animated.subtract(b, a), 0.5);
  const middle = Animated.add(a, half);
  const inner = Animated.subtract(0.5, half);
  const radius = size / 2;
  const fill: ViewStyle = { position: 'absolute', top: 0, left: 0, width: size, height: size };
  return <>{[middle, b].map((boundary, index) => (
    <Animated.View key={index} pointerEvents="none" style={[fill, { opacity, transform: [{ rotate: degrees(boundary, -180, 180) }] }]}>
      <View style={{ position: 'absolute', left: radius, width: radius, height: size, overflow: 'hidden' }}>
        <Animated.View style={{ position: 'absolute', left: -radius, width: size, height: size, borderRadius: radius,
          overflow: 'hidden', transform: [{ rotate: degrees(inner, 0, 360) }] }}>
          <View style={{ position: 'absolute', left: radius, width: radius, height: size, backgroundColor: color }} />
        </Animated.View>
      </View>
    </Animated.View>
  ))}</>;
}

export function DonutRing({ segments, size = 160, thickness = 24, background, track }: {
  segments: RingSegment[]; size?: number; thickness?: number; background: string; track: string;
}) {
  const ends = segments.reduce<number[]>((out, x) => { out.push(Math.min(1, (out[out.length - 1] ?? 0) + (Number.isFinite(x.fraction) ? Math.max(0, x.fraction) : 0))); return out; }, []);
  const radius = size / 2;
  return <View pointerEvents="none" accessible={false} style={{ width: size, height: size, borderRadius: radius,
    overflow: 'hidden', backgroundColor: track }}>
    {segments.map((segment, index) => {
      const start = ends[index - 1] ?? 0;
      const cursor = ends[index];
      return <Sector key={segment.key} start={start} end={cursor} color={segment.color} selected={segment.selected} size={size} />;
    })}
    <View style={{ position: 'absolute', top: thickness, left: thickness, width: size - thickness * 2,
      height: size - thickness * 2, borderRadius: radius, backgroundColor: background,
      borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)' }} />
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width: size, height: size,
      borderRadius: radius, borderWidth: 1, borderTopColor: 'rgba(255,255,255,0.32)',
      borderLeftColor: 'rgba(255,255,255,0.18)', borderRightColor: 'rgba(0,0,0,0.10)',
      borderBottomColor: 'rgba(0,0,0,0.18)' }} />
  </View>;
}
