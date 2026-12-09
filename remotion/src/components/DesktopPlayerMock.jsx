import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { VideoCanvas } from './VideoCanvas';

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export const DesktopPlayerMock = ({ style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Simulated 2x Hold-to-Boost from frame 38 to 95, then 4.0x speed badge at 98..135
  const isBoosting2x = frame >= 38 && frame < 95;
  const isSpeed4x = frame >= 98 && frame < 145;
  const speedMultiplier = isBoosting2x ? 2.0 : isSpeed4x ? 3.2 : 1.0;

  const boostScale = spring({
    frame: isBoosting2x ? frame - 38 : 0,
    fps,
    config: { damping: 16, stiffness: 220 },
  });

  // Video scrubber progress (starts around 34%, advances faster during 2x/4x)
  const extraAdvance =
    (frame > 38 ? Math.min(frame - 38, 57) * 0.12 : 0) +
    (frame > 98 ? Math.min(frame - 98, 47) * 0.2 : 0);
  const progressPct = Math.min(92, 34 + frame * 0.08 + extraAdvance);
  const currentSec = 868 + Math.floor(frame * 0.55 + extraAdvance * 12);

  // Simulated cursor position moving onto canvas and holding click
  const cursorX = interpolate(frame, [0, 32, 95, 130], [72, 54, 54, 83], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const cursorY = interpolate(frame, [0, 32, 95, 130], [74, 46, 46, 90], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const showCursor = frame < 138;

  const activeSubtitle =
    frame < 85
      ? 'FFmpeg Direct: HEVC 10-bit 4K diputar mulus'
      : frame < 230
        ? 'Tahan Spasi atau Klik untuk akselerasi 2x seketika'
        : 'Subtitle .SRT & .ASS tampil tajam tanpa lag';

  return (
    <div
      style={{
        width: 980,
        height: 580,
        borderRadius: 14,
        overflow: 'hidden',
        backgroundColor: '#0F0F0F',
        border: '1px solid rgba(255,255,255,0.16)',
        boxShadow: '0 36px 90px rgba(0,0,0,0.78)',
        display: 'flex',
        flexDirection: 'column',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        color: '#FFFFFF',
        ...style,
      }}
    >
      {/* KEIOL Desktop Frameless Titlebar */}
      <div
        style={{
          height: 40,
          backgroundColor: 'rgba(18, 18, 18, 0.94)',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 14px',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <svg viewBox="0 0 28 28" width="22" height="22">
            <rect width="28" height="28" rx="6" fill="#0F0F14" />
            <rect width="28" height="28" rx="6" fill="none" stroke="#E50914" strokeWidth="1.5" />
            <rect x="7" y="6" width="3.5" height="16" rx="1.5" fill="#FFFFFF" />
            <polygon points="13,8 22,14 13,20" fill="#E50914" />
            <polygon points="12,14 21,22 18,22 10,15" fill="#FFFFFF" />
          </svg>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#F1F1F1', letterSpacing: '0.02em' }}>
            KEIOL
          </span>
          <span style={{ fontSize: 12.5, color: '#B3B3B3', marginLeft: 4 }}>
            Coastal_Horizon_4K_HDR.mkv
          </span>
          <span
            style={{
              fontSize: 10.5,
              fontWeight: 700,
              padding: '2px 7px',
              borderRadius: 4,
              backgroundColor: 'rgba(229, 9, 20, 0.2)',
              border: '1px solid rgba(229, 9, 20, 0.5)',
              color: '#FECACA',
            }}
          >
            FFmpeg Direct
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14, color: '#AAAAAA', fontSize: 12 }}>
          <span>HEVC 10-bit</span>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginLeft: 8 }}>
            <span style={{ width: 10, height: 1.5, backgroundColor: '#AAAAAA', display: 'inline-block' }} />
            <span style={{ width: 9, height: 9, border: '1.5px solid #AAAAAA', display: 'inline-block' }} />
            <span style={{ fontSize: 14, lineHeight: 1, color: '#D4D4D4' }}>×</span>
          </div>
        </div>
      </div>

      {/* Video Surface */}
      <div style={{ position: 'relative', flex: 1, overflow: 'hidden' }}>
        <VideoCanvas speedMultiplier={speedMultiplier} subtitleText={activeSubtitle} />

        {/* 2X Hold-to-Boost Indicator Pill */}
        {isBoosting2x && (
          <div
            style={{
              position: 'absolute',
              top: 22,
              left: '50%',
              transform: `translateX(-50%) scale(${boostScale})`,
              backgroundColor: 'rgba(15, 15, 18, 0.86)',
              border: '1px solid rgba(255,255,255,0.2)',
              borderRadius: 999,
              padding: '7px 16px',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 13.5,
              fontWeight: 700,
              boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
            }}
          >
            <span style={{ color: '#FFFFFF' }}>2.0x Kecepatan</span>
            <span style={{ color: '#E50914', fontWeight: 900 }}>&gt;&gt;</span>
          </div>
        )}

        {/* Speed 4.0x OSD Badge */}
        {isSpeed4x && (
          <div
            style={{
              position: 'absolute',
              top: 22,
              left: '50%',
              transform: 'translateX(-50%)',
              backgroundColor: 'rgba(15, 15, 18, 0.88)',
              border: '1px solid rgba(229,9,20,0.55)',
              borderRadius: 8,
              padding: '7px 16px',
              fontSize: 13.5,
              fontWeight: 700,
            }}
          >
            Kecepatan Putar: 4.0x
          </div>
        )}

        {/* Simulated Pointer Cursor */}
        {showCursor && (
          <div
            style={{
              position: 'absolute',
              left: `${cursorX}%`,
              top: `${cursorY}%`,
              pointerEvents: 'none',
              transform: isBoosting2x ? 'scale(0.88)' : 'scale(1)',
            }}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <path
                d="M4 3L19 12.5L11.5 14L8.5 21L4 3Z"
                fill="#FFFFFF"
                stroke="#0F0F0F"
                strokeWidth="1.8"
              />
            </svg>
          </div>
        )}

        {/* YouTube-Style Bottom Player Controls */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            padding: '28px 18px 12px',
            background: 'linear-gradient(180deg, transparent 0%, rgba(0,0,0,0.88) 100%)',
          }}
        >
          {/* Scrubber Bar */}
          <div
            style={{
              position: 'relative',
              height: 5,
              borderRadius: 999,
              backgroundColor: 'rgba(255,255,255,0.24)',
              marginBottom: 10,
            }}
          >
            <div
              style={{
                width: `${Math.min(98, progressPct + 14)}%`,
                height: '100%',
                borderRadius: 999,
                backgroundColor: 'rgba(255,255,255,0.36)',
                position: 'absolute',
              }}
            />
            <div
              style={{
                width: `${progressPct}%`,
                height: '100%',
                borderRadius: 999,
                backgroundColor: '#E50914',
                position: 'relative',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  right: -6,
                  top: -4,
                  width: 13,
                  height: 13,
                  borderRadius: '50%',
                  backgroundColor: '#E50914',
                  border: '2px solid #FFFFFF',
                }}
              />
            </div>
          </div>

          {/* Controls Row */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              {/* Pause icon */}
              <svg width="20" height="20" viewBox="0 0 24 24" fill="#FFFFFF">
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
              {/* Next track */}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="#E5E5E5">
                <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
              </svg>
              {/* Volume */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="#FFFFFF">
                  <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02z" />
                </svg>
                <div style={{ width: 52, height: 3, backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 99 }}>
                  <div style={{ width: '78%', height: '100%', backgroundColor: '#FFFFFF', borderRadius: 99 }} />
                </div>
              </div>
              <span
                style={{
                  fontSize: 12.5,
                  color: '#F1F1F1',
                  fontVariantNumeric: 'tabular-nums',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                }}
              >
                {formatClock(currentSec)} / 42:10
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 12, fontWeight: 700 }}>
              <span
                style={{
                  padding: '3px 8px',
                  borderRadius: 4,
                  backgroundColor: isSpeed4x ? '#E50914' : 'rgba(255,255,255,0.14)',
                  color: '#FFFFFF',
                }}
              >
                {isSpeed4x ? '4.0x' : isBoosting2x ? '2.0x' : '1.0x'}
              </span>
              <span
                style={{
                  padding: '2px 7px',
                  borderRadius: 4,
                  border: '1.5px solid #FFFFFF',
                  fontSize: 11,
                }}
              >
                CC
              </span>
              {/* Miniplayer PiP icon */}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="#FFFFFF">
                <path d="M19 7h-8v6h8V7zm2-4H3c-1.1 0-2 .9-2 2v14c0 1.1.9 1.98 2 1.98h18c1.1 0 2-.88 2-1.98V5c0-1.1-.9-2-2-2zm0 16.01H3V4.98h18v14.03z" />
              </svg>
              {/* Fullscreen icon */}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="#FFFFFF">
                <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z" />
              </svg>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
