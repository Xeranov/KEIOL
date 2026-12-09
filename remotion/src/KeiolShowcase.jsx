import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { DesktopPlayerMock } from './components/DesktopPlayerMock';
import { MobilePlayerMock } from './components/MobilePlayerMock';

export const KeiolShowcase = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Choreography (360 frames = 12s seamless loop):
  // 0..125: Desktop Player in center-right focus, Mobile softly docked/entering
  // 125..255: Mobile Player sweeps into primary focus while Desktop steps back with Apple-like depth
  // 255..360: Both devices frame cleanly in dual composition, gliding back to frame 0 pose

  const introSpring = spring({
    frame,
    fps,
    config: { damping: 20, stiffness: 90 },
  });

  const desktopScale = interpolate(
    frame,
    [0, 125, 165, 255, 315, 360],
    [1.04, 1.04, 0.84, 0.84, 1.04, 1.04],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const desktopX = interpolate(
    frame,
    [0, 125, 165, 255, 315, 360],
    [220, 220, 40, 40, 220, 220],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const desktopY = interpolate(
    frame,
    [0, 125, 165, 255, 315, 360],
    [0, 0, -56, -56, 0, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const desktopOpacity = interpolate(
    frame,
    [0, 125, 165, 255, 315, 360],
    [1, 1, 0.56, 0.65, 1, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const mobileScale = interpolate(
    frame,
    [0, 115, 160, 255, 315, 360],
    [0.68, 0.68, 1.12, 1.05, 0.68, 0.68],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const mobileX = interpolate(
    frame,
    [0, 115, 160, 255, 315, 360],
    [520, 520, 260, 340, 520, 520],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const mobileY = interpolate(
    frame,
    [0, 115, 160, 255, 315, 360],
    [200, 200, 120, 165, 200, 200],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const mobileOpacity = interpolate(
    frame,
    [0, 90, 140, 315, 360],
    [0.86, 0.92, 1, 0.86, 0.86],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // Subtle crimson studio lighting sweep
  const lightX = interpolate(frame, [0, 180, 360], [66, 78, 66]);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: '#0E0E10',
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* Studio backdrop lighting */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(circle 760px at ${lightX}% 42%, rgba(229, 9, 20, 0.16), transparent 68%), radial-gradient(circle 900px at 30% 80%, rgba(255, 255, 255, 0.04), transparent 60%)`,
        }}
      />

      {/* Desktop Video Player Frame */}
      <div
        style={{
          position: 'absolute',
          transform: `translate(${desktopX}px, ${desktopY}px) scale(${desktopScale * (0.96 + introSpring * 0.04)})`,
          opacity: desktopOpacity,
          zIndex: 10,
        }}
      >
        <DesktopPlayerMock />
      </div>

      {/* Mobile Video Player Frame */}
      <div
        style={{
          position: 'absolute',
          transform: `translate(${mobileX}px, ${mobileY}px) scale(${mobileScale})`,
          opacity: mobileOpacity,
          zIndex: 20,
        }}
      >
        <MobilePlayerMock />
      </div>
    </AbsoluteFill>
  );
};
