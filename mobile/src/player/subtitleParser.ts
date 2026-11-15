/**
 * KEIOL Mobile - Subtitle Parser (SRT & WebVTT)
 * High-performance parser with timing offset/delay support
 */

export interface SubtitleCue {
  id?: string;
  start: number; // in seconds
  end: number;   // in seconds
  text: string;
}

/**
 * Konversi timecode string (00:01:23,456 atau 01:23.456) ke detik
 */
function parseTimestamp(timeStr: string): number {
  const clean = timeStr.trim().replace(',', '.');
  const parts = clean.split(':');
  
  if (parts.length === 3) {
    const hours = parseFloat(parts[0]) || 0;
    const minutes = parseFloat(parts[1]) || 0;
    const seconds = parseFloat(parts[2]) || 0;
    return hours * 3600 + minutes * 60 + seconds;
  } else if (parts.length === 2) {
    const minutes = parseFloat(parts[0]) || 0;
    const seconds = parseFloat(parts[1]) || 0;
    return minutes * 60 + seconds;
  }
  return parseFloat(clean) || 0;
}

/**
 * Bersihkan tag HTML atau styling dari teks subtitle
 */
function stripFormatting(rawText: string): string {
  return rawText
    .replace(/<[^>]+>/g, '')
    .replace(/\{[^}]+\}/g, '')
    .trim();
}

/**
 * Parse teks SRT atau WebVTT menjadi array SubtitleCue
 */
export function parseSubtitleText(content: string): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  if (!content) return cues;

  // Normalisasi newline
  const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n\s*\n/);

  const timeRegex = /((?:\d{1,2}:)?\d{1,2}:\d{1,2}[,.]\d{1,3})\s*-->\s*((?:\d{1,2}:)?\d{1,2}:\d{1,2}[,.]\d{1,3})/;

  for (const block of blocks) {
    const lines = block.trim().split('\n');
    if (lines.length === 0) continue;

    let timeLineIndex = -1;
    for (let i = 0; i < lines.length; i++) {
      if (timeRegex.test(lines[i])) {
        timeLineIndex = i;
        break;
      }
    }

    if (timeLineIndex === -1) continue;

    const match = lines[timeLineIndex].match(timeRegex);
    if (!match) continue;

    const start = parseTimestamp(match[1]);
    const end = parseTimestamp(match[2]);

    const textLines = lines.slice(timeLineIndex + 1);
    const text = stripFormatting(textLines.join('\n'));

    if (text && end > start) {
      cues.push({
        id: timeLineIndex > 0 ? lines[0].trim() : undefined,
        start,
        end,
        text,
      });
    }
  }

  // Urutkan berdasarkan waktu mulai
  return cues.sort((a, b) => a.start - b.start);
}

/**
 * Cari teks subtitle yang aktif pada detik pemutaran tertentu dengan offset
 */
export function getActiveSubtitleText(cues: SubtitleCue[], currentTime: number, offsetSeconds = 0): string {
  if (!cues || cues.length === 0) return '';
  const adjustedTime = currentTime - offsetSeconds;

  const active = cues.filter(cue => adjustedTime >= cue.start && adjustedTime <= cue.end);
  if (active.length === 0) return '';

  return active.map(c => c.text).join('\n');
}
