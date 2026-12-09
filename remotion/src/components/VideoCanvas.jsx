import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';

/**
 * Procedural cinematic landscape video scene rendered inside the mock Desktop & Mobile players.
 * Gives the appearance of a real high-bitrate 4K nature/aerial video playing smoothly.
 */
export const VideoCanvas = ({ speedMultiplier = 1, brightness = 1, seedOffset = 0, subtitleText = '' }) => {
  const frame = useCurrentFrame();
  const t = (frame + seedOffset) * 0.032 * speedMultiplier;

  const sunX = 52 + Math.sin(t * 0.35) * 6;
  const sunY = 38 + Math.cos(t * 0.25) * 3;
  const cloudShiftA = (t * 14) % 140;
  const cloudShiftB = (t * 9) % 140;
  const waveShift = Math.sin(t * 1.4) * 10;
  const mountainParallax = Math.sin(t * 0.45) * 16;

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: 'linear-gradient(180deg, #0D1B2A 0%, #1B263B 32%, #415A77 56%, #B54434 78%, #1C1917 100%)',
        filter: `brightness(${brightness}) saturate(1.12)`,
      }}
    >
      {/* Atmospheric sun glow */}
      <div
        style={{
          position: 'absolute',
          left: `${sunX}%`,
          top: `${sunY}%`,
          width: 240,
          height: 240,
          transform: 'translate(-50%, -50%)',
          borderRadius: '50%',
          background:
            'radial-gradient(circle, rgba(255,214,153,0.92) 0%, rgba(245,130,68,0.52) 32%, rgba(229,9,20,0.16) 62%, transparent 76%)',
        }}
      />

      {/* Drifting high-altitude clouds */}
      <div
        style={{
          position: 'absolute',
          top: '18%',
          left: `${-30 + cloudShiftA}%`,
          width: '46%',
          height: 28,
          borderRadius: 999,
          background: 'linear-gradient(90deg, transparent, rgba(255,232,208,0.18), transparent)',
          filter: 'blur(6px)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: '29%',
          left: `${20 - cloudShiftB * 0.4}%`,
          width: '52%',
          height: 20,
          borderRadius: 999,
          background: 'linear-gradient(90deg, transparent, rgba(255,190,145,0.16), transparent)',
          filter: 'blur(5px)',
        }}
      />

      {/* Distant mountain ridge */}
      <svg
        viewBox="0 0 1200 400"
        preserveAspectRatio="none"
        style={{
          position: 'absolute',
          bottom: '24%',
          left: -30 + mountainParallax * 0.5,
          width: '108%',
          height: '44%',
        }}
      >
        <path
          d="M0,400 L0,235 L140,175 L270,220 L420,125 L575,205 L730,115 L895,195 L1055,140 L1200,205 L1200,400 Z"
          fill="#1B2230"
          opacity="0.88"
        />
        <path
          d="M0,400 L0,275 L190,225 L340,260 L495,180 L670,255 L830,175 L990,245 L1200,210 L1200,400 Z"
          fill="#121620"
        />
      </svg>

      {/* Reflective water foreground */}
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: '26%',
          background: 'linear-gradient(180deg, #171D28 0%, #0A0D12 100%)',
          borderTop: '1px solid rgba(255,200,150,0.18)',
        }}
      >
        {[0, 1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            style={{
              position: 'absolute',
              top: `${14 + idx * 18}%`,
              left: `${sunX - 8 + Math.sin(t + idx) * 2}%`,
              width: `${16 - idx * 1.8}%`,
              height: 3,
              transform: `translateX(${waveShift * (idx % 2 === 0 ? 0.3 : -0.3)}px)`,
              borderRadius: 99,
              background: 'rgba(255, 195, 130, 0.35)',
            }}
          />
        ))}
      </div>

      {/* Subtle cinematic vignette */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(180deg, rgba(0,0,0,0.34) 0%, transparent 22%, transparent 66%, rgba(0,0,0,0.72) 100%)',
        }}
      />

      {/* Subtitle sample */}
      {subtitleText ? (
        <div
          style={{
            position: 'absolute',
            bottom: '16%',
            left: '50%',
            transform: 'translateX(-50%)',
            backgroundColor: 'rgba(10, 10, 12, 0.78)',
            color: '#FFFFFF',
            padding: '6px 16px',
            borderRadius: 6,
            fontSize: 16,
            fontWeight: 600,
            letterSpacing: '0.01em',
            whiteSpace: 'nowrap',
            boxShadow: '0 4px 16px rgba(0,0,0,0.45)',
          }}
        >
          {subtitleText}
        </div>
      ) : null}
    </div>
  );
};
