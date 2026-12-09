import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { VideoCanvas } from './VideoCanvas';

export const MobilePlayerMock = ({ style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Mobile gesture showcase timeline:
  // 145..185: Double tap right +10s ripple
  // 188..235: Vertical swipe brightness OSD (left side)
  // 238..285: 2X Hold-to-Boost mobile touch
  const showDoubleTap = frame >= 148 && frame < 182;
  const showBrightnessOsd = frame >= 186 && frame < 235;
  const showMobileBoost = frame >= 238 && frame < 292;

  const brightnessProgress = interpolate(frame, [186, 224], [0.68, 1.15], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const brightnessBarPct = Math.round(
    interpolate(frame, [186, 224], [58, 92], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    })
  );

  const rippleScale = spring({
    frame: showDoubleTap ? frame - 148 : 0,
    fps,
    config: { damping: 14, stiffness: 180 },
  });

  const mobileProgress = Math.min(88, 22 + frame * 0.14 + (frame > 160 ? 6 : 0));

  return (
    <div
      style={{
        width: 680,
        height: 334,
        borderRadius: 34,
        padding: 10,
        background: 'linear-gradient(145deg, #2C2C30 0%, #141416 55%, #09090B 100%)',
        border: '1.5px solid rgba(255,255,255,0.2)',
        boxShadow: '0 32px 80px rgba(0,0,0,0.85)',
        display: 'flex',
        position: 'relative',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        color: '#FFFFFF',
        ...style,
      }}
    >
      {/* Dynamic island / camera notch on left landscape edge */}
      <div
        style={{
          position: 'absolute',
          left: 18,
          top: '50%',
          transform: 'translateY(-50%)',
          width: 10,
          height: 54,
          borderRadius: 99,
          backgroundColor: '#050506',
          zIndex: 30,
          border: '1px solid rgba(255,255,255,0.08)',
        }}
      />

      {/* Inner Android screen */}
      <div
        style={{
          position: 'relative',
          flex: 1,
          borderRadius: 24,
          overflow: 'hidden',
          backgroundColor: '#000000',
        }}
      >
        <VideoCanvas
          speedMultiplier={showMobileBoost ? 2.0 : 1.0}
          brightness={showBrightnessOsd ? brightnessProgress : 1.0}
          seedOffset={120}
          subtitleText="Gestur ketuk & geser responsif di Android"
        />

        {/* Mobile Top Bar */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            padding: '12px 18px 18px 26px',
            background: 'linear-gradient(180deg, rgba(0,0,0,0.78) 0%, transparent 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="#FFFFFF">
              <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z" />
            </svg>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 700 }}>Mountain_Timelapse_1080p.mp4</div>
              <div style={{ fontSize: 10.5, color: '#D4D4D4' }}>KEIOL Mobile Player</div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {/* Lock icon */}
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 700,
                padding: '2px 6px',
                borderRadius: 4,
                border: '1.5px solid #FFFFFF',
              }}
            >
              CC
            </span>
            {/* Gear */}
            <svg width="17" height="17" viewBox="0 0 24 24" fill="#FFFFFF">
              <path d="M19.14 12.94c.04-.3.06-.61.06-.94s-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z" />
            </svg>
          </div>
        </div>

        {/* Double-Tap +10s Right Ripple */}
        {showDoubleTap && (
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              right: 0,
              width: '44%',
              background: 'radial-gradient(circle at 60% 50%, rgba(255,255,255,0.28), rgba(255,255,255,0.06))',
              borderTopLeftRadius: '100%',
              borderBottomLeftRadius: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              transform: `scale(${0.85 + rippleScale * 0.15})`,
            }}
          >
            <div style={{ fontSize: 18, fontWeight: 800 }}>+10 detik &gt;&gt;</div>
            <div style={{ fontSize: 11, color: '#E5E5E5', marginTop: 2 }}>Ketuk ganda kanan</div>
          </div>
        )}

        {/* Vertical Brightness Swipe OSD */}
        {showBrightnessOsd && (
          <div
            style={{
              position: 'absolute',
              left: 42,
              top: '50%',
              transform: 'translateY(-50%)',
              backgroundColor: 'rgba(15, 15, 18, 0.84)',
              border: '1px solid rgba(255,255,255,0.16)',
              borderRadius: 14,
              padding: '12px 10px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2">
              <circle cx="12" cy="12" r="5" />
              <line x1="12" y1="1" x2="12" y2="3" />
              <line x1="12" y1="21" x2="12" y2="23" />
              <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
              <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
            </svg>
            <div
              style={{
                width: 6,
                height: 86,
                borderRadius: 99,
                backgroundColor: 'rgba(255,255,255,0.22)',
                display: 'flex',
                alignItems: 'flex-end',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: '100%',
                  height: `${brightnessBarPct}%`,
                  backgroundColor: '#FFFFFF',
                  borderRadius: 99,
                }}
              />
            </div>
            <span style={{ fontSize: 10.5, fontWeight: 700 }}>{brightnessBarPct}%</span>
          </div>
        )}

        {/* Mobile 2X Hold Boost Pill */}
        {showMobileBoost && (
          <div
            style={{
              position: 'absolute',
              top: 50,
              left: '50%',
              transform: 'translateX(-50%)',
              backgroundColor: 'rgba(15, 15, 18, 0.86)',
              border: '1px solid rgba(255,255,255,0.22)',
              borderRadius: 999,
              padding: '5px 14px',
              fontSize: 12,
              fontWeight: 800,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span>2.0x</span>
            <span style={{ color: '#E50914' }}>&gt;&gt;</span>
          </div>
        )}

        {/* Mobile Bottom Scrubber & Fit/Fill */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            padding: '18px 20px 10px 26px',
            background: 'linear-gradient(180deg, transparent 0%, rgba(0,0,0,0.88) 100%)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 11,
              color: '#E5E5E5',
              marginBottom: 6,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span>08:42</span>
            <span>18:30</span>
          </div>
          <div
            style={{
              height: 4,
              borderRadius: 99,
              backgroundColor: 'rgba(255,255,255,0.28)',
              marginBottom: 6,
            }}
          >
            <div
              style={{
                width: `${mobileProgress}%`,
                height: '100%',
                borderRadius: 99,
                backgroundColor: '#E50914',
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
