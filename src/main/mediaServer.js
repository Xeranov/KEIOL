const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { ffmpegPath } = require('./binHelper');
const { debugLog } = require('./debugLogger');
const { dohFetch, isPrivateOrReservedIp } = require('./dohResolver');
let electronApp = null;
try {
  electronApp = require('electron').app;
} catch (e) {}

class MediaServer {
  constructor() {
    this.server = null;
    this.port = 0;
    this.activeProcesses = new Map(); // reqId -> ChildProcess
    this.idlixSessions = new Map(); // sid -> sessionObj
    this.idlixRefreshPromises = new Map(); // sid -> in-flight renewal Promise
    this.megaCache = new Map(); // fileId -> { g, s, aesKey, nonce, ts }
  }

  start() {
    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => {
        this.handleRequest(req, res);
      });

      // Listen on localhost with random free port (0)
      this.server.listen(0, '127.0.0.1', () => {
        this.port = this.server.address().port;
        resolve(this.port);
      });

      this.server.on('error', (err) => {
        reject(err);
      });
    });
  }

  stop() {
    // Kill any remaining ffmpeg processes
    for (const [id, proc] of this.activeProcesses.entries()) {
      try {
        proc.kill('SIGKILL');
      } catch (e) {}
    }
    this.activeProcesses.clear();

    this.closeAllIdlixSessions();

    if (this.server) {
      this.server.close();
    }
  }

  closeAllIdlixSessions() {
    for (const sid of Array.from(this.idlixSessions.keys())) {
      this.closeIdlixSession(sid);
    }
    this.idlixRefreshPromises.clear();
  }

  handleRequest(req, res) {
    // Enable CORS for localhost renderer
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      const parsedUrl = new URL(req.url, `http://127.0.0.1:${this.port}`);
      const pathname = parsedUrl.pathname;

      if (pathname === '/file') {
        this.handleDirectFile(parsedUrl, req, res);
      } else if (pathname === '/stream') {
        this.handleFfmpegStream(parsedUrl, req, res);
      } else if (pathname === '/subtitle') {
        this.handleSubtitleExtract(parsedUrl, req, res);
      } else if (pathname === '/thumbnail') {
        this.handleThumbnail(parsedUrl, req, res);
      } else if (pathname === '/image-proxy') {
        this.handleImageProxy(parsedUrl, req, res);
      } else if (pathname === '/idlix-hls/master.m3u8') {
        this.handleIdlixMaster(parsedUrl, req, res);
      } else if (pathname === '/idlix-hls/playlist.m3u8') {
        this.handleIdlixPlaylist(parsedUrl, req, res);
      } else if (pathname === '/idlix-hls/segment') {
        this.handleIdlixSegment(parsedUrl, req, res);
      } else if (pathname === '/idlix-hls/session-status') {
        this.handleIdlixSessionStatus(parsedUrl, req, res);
      } else if (pathname === '/idlix-hls/close-session') {
        this.handleIdlixCloseSession(parsedUrl, req, res);
      } else if (pathname === '/lk21-hls/playlist.m3u8') {
        this.handleLk21Playlist(parsedUrl, req, res);
      } else if (pathname === '/lk21-hls/segment') {
        this.handleLk21Segment(parsedUrl, req, res);
      } else if (pathname === '/lk21-embed') {
        this.handleLk21Embed(parsedUrl, res);
      } else if (pathname === '/mega-stream') {
        this.handleMegaStream(parsedUrl, req, res);
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
      }
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
      }
      res.end(`Internal Server Error: ${err.message}`);
    }
  }

  /**
   * Serves local video files directly with full HTTP 206 Partial Content (range requests)
   */
  handleDirectFile(url, req, res) {
    const filePath = url.searchParams.get('path');
    if (!filePath || !fs.existsSync(filePath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('File not found');
      return;
    }

    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    const ext = path.extname(filePath).toLowerCase();
    let mimeType = 'video/mp4';
    if (ext === '.webm') mimeType = 'video/webm';
    else if (ext === '.ogg' || ext === '.ogv') mimeType = 'video/ogg';
    else if (ext === '.mkv') mimeType = 'video/x-matroska';
    else if (ext === '.mov') mimeType = 'video/quicktime';
    else if (ext === '.jpg' || ext === '.jpeg') mimeType = 'image/jpeg';
    else if (ext === '.png') mimeType = 'image/png';
    else if (ext === '.webp') mimeType = 'image/webp';
    else if (ext === '.svg') mimeType = 'image/svg+xml';

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

      if (start >= fileSize) {
        res.writeHead(416, {
          'Content-Range': `bytes */${fileSize}`
        });
        res.end();
        return;
      }

      const chunksize = (end - start) + 1;
      const file = fs.createReadStream(filePath, { start, end });

      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunksize,
        'Content-Type': mimeType
      });

      file.pipe(res);
      req.socket?.on('close', () => {
        file.destroy();
      });
    } else {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Accept-Ranges': 'bytes',
        'Content-Type': mimeType
      });

      const file = fs.createReadStream(filePath);
      file.pipe(res);
      req.socket?.on('close', () => {
        file.destroy();
      });
    }
  }

  /**
   * Streams media via FFmpeg (transmux or full transcode to fragmented MP4)
   */
  handleFfmpegStream(url, req, res) {
    const filePath = url.searchParams.get('path');
    const seekStr = url.searchParams.get('seek') || '0';
    const mode = url.searchParams.get('mode') || 'transmux';
    const audioIndex = url.searchParams.get('audio') || '0';

    const isRemote = filePath && (filePath.startsWith('http://') || filePath.startsWith('https://'));

    if (!filePath || (!isRemote && !fs.existsSync(filePath))) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('File not found');
      return;
    }

    const seekSec = Math.max(0, parseFloat(seekStr) || 0);

    const args = [];

    // Seeking before input for fast keyframe seek
    if (seekSec > 0) {
      args.push('-ss', seekSec.toString());
    }

    if (isRemote) {
      if (filePath.includes('vidcache.net') || filePath.includes('yourupload.com')) {
        args.push(
          '-referer', 'https://www.yourupload.com/',
          '-user_agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          '-headers', 'Referer: https://www.yourupload.com/\r\nUser-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36\r\n'
        );
      } else if (filePath.includes('vidhide') || filePath.includes('dramiyos') || filePath.includes('acek')) {
        args.push(
          '-referer', 'https://odvidhide.com/',
          '-user_agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          '-headers', 'Referer: https://odvidhide.com/\r\nUser-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36\r\n'
        );
      } else if (filePath.includes('majorplay.net') || filePath.includes('idlixku.com') || filePath.includes('/v/z') || filePath.includes('.majorplay.') || filePath.includes('akademivo') || filePath.includes('aspireheightsacademy') || filePath.includes('edubambu')) {
        args.push(
          '-referer', 'https://z4.idlixku.com/',
          '-user_agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          '-headers', 'Referer: https://z4.idlixku.com/\r\nUser-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36\r\n'
        );
      } else {
        args.push(
          '-user_agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        );
      }
      args.push('-reconnect', '1', '-reconnect_at_eof', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '2');
    }

    args.push('-i', filePath);

    // Map primary video and chosen audio track
    args.push('-map', '0:v:0');
    args.push('-map', `0:a:${audioIndex}?`);

    if (mode === 'transmux') {
      // Copy video without re-encoding, transcode audio to standard AAC
      args.push(
        '-c:v', 'copy',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-ac', '2'
      );
    } else {
      // Full transcode with ultrafast preset
      args.push(
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-tune', 'zerolatency',
        '-crf', '22',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-ac', '2'
      );
    }

    // Output fragmented MP4 over stdout pipe
    args.push(
      '-f', 'mp4',
      '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
      'pipe:1'
    );

    const ffmpegProc = spawn(ffmpegPath, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    const reqId = `${Date.now()}-${Math.random()}`;
    this.activeProcesses.set(reqId, ffmpegProc);

    res.writeHead(200, {
      'Content-Type': 'video/mp4',
      'Transfer-Encoding': 'chunked',
      'Connection': 'keep-alive',
      'X-Content-Type-Options': 'nosniff'
    });

    ffmpegProc.stdout.pipe(res);

    // Clean up when client disconnects or process ends
    const cleanup = () => {
      this.activeProcesses.delete(reqId);
      try {
        if (!ffmpegProc.killed) {
          ffmpegProc.kill('SIGKILL');
        }
      } catch (e) {}
    };

    req.socket?.on('close', cleanup);
    res.on('finish', cleanup);
    res.on('close', cleanup);
    ffmpegProc.on('exit', () => {
      this.activeProcesses.delete(reqId);
    });
    ffmpegProc.on('error', (err) => {
      console.error('[MediaServer FFmpeg error]:', err);
      cleanup();
    });
  }

  /**
   * Extracts embedded subtitle track and converts on the fly to WebVTT
   */
  handleSubtitleExtract(url, req, res) {
    const filePath = url.searchParams.get('path');
    const trackIndex = url.searchParams.get('track') || '0';

    if (!filePath || !fs.existsSync(filePath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('File not found');
      return;
    }

    const args = [
      '-i', filePath,
      '-map', `0:s:${trackIndex}`,
      '-f', 'webvtt',
      'pipe:1'
    ];

    const ffmpegProc = spawn(ffmpegPath, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore']
    });

    res.writeHead(200, {
      'Content-Type': 'text/vtt; charset=utf-8',
      'Access-Control-Allow-Origin': '*'
    });

    ffmpegProc.stdout.pipe(res);

    ffmpegProc.on('error', (err) => {
      console.error('[MediaServer Subtitle FFmpeg error]:', err);
    });

    const killSub = () => {
      try {
        if (!ffmpegProc.killed) ffmpegProc.kill('SIGKILL');
      } catch (e) {}
    };
    req.socket?.on('close', killSub);
    res.on('close', killSub);
    res.on('finish', killSub);
  }

  getCacheDir() {
    if (electronApp && typeof electronApp.getPath === 'function') {
      try {
        return electronApp.getPath('userData');
      } catch (e) {}
    }
    return path.join(process.cwd(), '.cache');
  }

  /**
   * Generates or serves cached video thumbnail (16:9 frame)
   */
  handleThumbnail(url, req, res) {
    const filePath = url.searchParams.get('path');
    if (!filePath || !fs.existsSync(filePath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('File not found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    // If it's already an image file (e.g. poster.jpg), serve directly
    if (['.jpg', '.jpeg', '.png', '.webp', '.svg'].includes(ext)) {
      const mime = ext === '.png' ? 'image/png' : (ext === '.webp' ? 'image/webp' : (ext === '.svg' ? 'image/svg+xml' : 'image/jpeg'));
      res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'public, max-age=86400' });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    const cacheDir = path.join(this.getCacheDir(), 'thumbnails');
    if (!fs.existsSync(cacheDir)) {
      try {
        fs.mkdirSync(cacheDir, { recursive: true });
      } catch (e) {}
    }

    const stat = fs.statSync(filePath);
    const rawTime = url.searchParams.get('time');
    let timePos = '00:00:03';
    let timeKey = 'default';

    if (rawTime) {
      const parsedNum = parseFloat(rawTime);
      if (!isNaN(parsedNum) && parsedNum >= 0) {
        timeKey = String(Math.floor(parsedNum));
        timePos = parsedNum.toFixed(2);
      } else {
        timeKey = rawTime;
        timePos = rawTime;
      }
    }

    const width = url.searchParams.get('width') || '480';
    const hash = crypto.createHash('md5').update(`${filePath}:${stat.size}:${stat.mtimeMs}:${timeKey}:${width}`).digest('hex');
    const thumbPath = path.join(cacheDir, `${hash}.jpg`);

    if (fs.existsSync(thumbPath)) {
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' });
      fs.createReadStream(thumbPath).pipe(res);
      return;
    }

    // Extract frame with ffmpeg-static at specified timestamp or 00:00:03
    const ffmpegProc = spawn(ffmpegPath, [
      '-ss', timePos,
      '-i', filePath,
      '-vframes', '1',
      '-q:v', '3',
      '-vf', `scale=${width}:-1`,
      thumbPath,
      '-y'
    ], {
      windowsHide: true
    });

    ffmpegProc.on('close', (code) => {
      if (code === 0 && fs.existsSync(thumbPath)) {
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' });
        fs.createReadStream(thumbPath).pipe(res);
      } else {
        // Fallback: try early frame 00:00:00.500
        const fallbackProc = spawn(ffmpegPath, [
          '-ss', '00:00:00.500',
          '-i', filePath,
          '-vframes', '1',
          '-q:v', '3',
          '-vf', `scale=${width}:-1`,
          thumbPath,
          '-y'
        ], {
          windowsHide: true
        });

        fallbackProc.on('error', (fErr) => {
          console.error('[MediaServer Fallback Thumbnail error]:', fErr);
          if (!res.headersSent) {
            res.writeHead(500, { 'Content-Type': 'text/plain' });
            res.end('Failed to generate thumbnail');
          }
        });

        fallbackProc.on('close', (fCode) => {
          if (fCode === 0 && fs.existsSync(thumbPath)) {
            res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' });
            fs.createReadStream(thumbPath).pipe(res);
          } else {
            if (!res.headersSent) {
              res.writeHead(500, { 'Content-Type': 'text/plain' });
              res.end('Failed to generate thumbnail');
            }
          }
        });
      }
    });

    ffmpegProc.on('error', (err) => {
      console.error('Thumbnail generation error:', err);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Thumbnail error');
      }
    });
  }

  registerIdlixSession({ sid, contentType, contentId, streamUrl, token, expiryTime }) {
    if (!sid) return null;
    let session = this.idlixSessions.get(sid);
    if (session) {
      if (streamUrl) session.streamUrl = streamUrl;
      if (token) session.token = token;
      if (expiryTime) session.expiryTime = expiryTime;
      if (contentType) session.contentType = contentType;
      if (contentId) session.contentId = contentId;
      session.lastAccessTime = Date.now();
    } else {
      session = {
        sid,
        contentType: contentType || '',
        contentId: contentId || '',
        streamUrl: streamUrl || '',
        token: token || '',
        expiryTime: expiryTime || (Date.now() + 3550 * 1000),
        lastAccessTime: Date.now(),
        proactiveTimer: null
      };
      this.idlixSessions.set(sid, session);
    }
    this.scheduleProactiveRefresh(sid);
    debugLog('MediaServer', `Registered HLS session sid=${sid}`, {
      expiryIso: new Date(session.expiryTime).toISOString()
    });
    return session;
  }

  scheduleProactiveRefresh(sid) {
    const session = this.idlixSessions.get(sid);
    if (!session) return;
    if (session.proactiveTimer) {
      clearTimeout(session.proactiveTimer);
      session.proactiveTimer = null;
    }

    // Refresh proactively 10 minutes before the 1-hour expiration (at minute 50)
    // to guarantee 100% seamless playback with zero lag or buffering stalls.
    const refreshTarget = session.expiryTime - 10 * 60 * 1000;
    const timeUntilRefresh = refreshTarget - Date.now();
    const delay = Math.max(10000, timeUntilRefresh);

    session.proactiveTimer = setTimeout(async () => {
      await this.triggerProactiveRefresh(sid);
    }, delay);
  }

  async triggerProactiveRefresh(sid) {
    const session = this.idlixSessions.get(sid);
    if (!session) return;

    // Skip proactive renewal once playback has been idle for 5+ minutes
    const idleTime = Date.now() - (session.lastAccessTime || 0);
    if (idleTime > 5 * 60 * 1000) {
      this.closeIdlixSession(sid);
      return;
    }

    try {
      await this.refreshIdlixSessionToken(sid, true);
    } catch (err) {
      console.warn(`[MediaServer] Proactive token refresh failed for ${sid}:`, err.message);
      const msg = err.message || '';
      const isHardStop =
        msg.includes('429') ||
        msg.includes('Too Many Requests') ||
        msg.includes('403') ||
        msg.includes('Forbidden') ||
        msg.includes('Playback verification required') ||
        msg.includes('verification');
      if (!isHardStop && session.expiryTime > Date.now()) {
        session.proactiveTimer = setTimeout(() => this.triggerProactiveRefresh(sid), 60 * 1000);
      }
    }
  }

  async refreshIdlixSessionToken(sid, force = false) {
    const session = this.idlixSessions.get(sid);
    if (!session) return null;
    if (!session.contentType || !session.contentId) {
      return session.token;
    }

    if (this.idlixRefreshPromises.has(sid)) {
      return await this.idlixRefreshPromises.get(sid);
    }

    const refreshPromise = (async () => {
      try {
        const idlixService = require('./idlixService');
        const streamResult = await idlixService.renewStreamSession(session.contentType, session.contentId);
        if (streamResult && streamResult.streamUrl) {
          const u = new URL(streamResult.streamUrl);
          const newToken = u.search.replace(/^\?/, '');
          const match = newToken.match(/\.(\d{10})-/);
          const newExpiry = match ? parseInt(match[1], 10) * 1000 : Date.now() + 3550 * 1000;

          session.streamUrl = streamResult.streamUrl;
          session.token = newToken;
          session.expiryTime = newExpiry;
          session.lastAccessTime = Date.now();

          this.scheduleProactiveRefresh(sid);
          return newToken;
        }
      } catch (err) {
        console.warn(`[MediaServer] Failed to renew stream session for ${sid}:`, err.message);
        throw err;
      } finally {
        this.idlixRefreshPromises.delete(sid);
      }
      return session.token;
    })();

    this.idlixRefreshPromises.set(sid, refreshPromise);
    return await refreshPromise;
  }

  async ensureFreshIdlixToken(sid) {
    const session = this.idlixSessions.get(sid);
    if (!session) return null;
    if (Date.now() >= session.expiryTime - 30 * 1000) {
      return await this.refreshIdlixSessionToken(sid, true);
    }
    return session.token;
  }

  closeIdlixSession(sid) {
    const session = this.idlixSessions.get(sid);
    if (session) {
      if (session.proactiveTimer) clearTimeout(session.proactiveTimer);
      this.idlixSessions.delete(sid);
      debugLog('MediaServer', `Closed HLS session sid=${sid}`);
    }
    this.idlixRefreshPromises.delete(sid);
  }

  handleIdlixSessionStatus(parsedUrl, req, res) {
    const sid = parsedUrl.searchParams.get('sid');
    const session = sid ? this.idlixSessions.get(sid) : null;
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(JSON.stringify({
      active: !!session,
      sid: session?.sid || null,
      expiryTime: session?.expiryTime || null,
      remainingSec: session?.expiryTime ? Math.max(0, Math.round((session.expiryTime - Date.now()) / 1000)) : 0
    }));
  }

  handleIdlixCloseSession(parsedUrl, req, res) {
    const sid = parsedUrl.searchParams.get('sid');
    if (sid) this.closeIdlixSession(sid);
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(JSON.stringify({ ok: true }));
  }

  async handleIdlixMaster(parsedUrl, req, res) {
    let targetUrl = parsedUrl.searchParams.get('url');
    if (!targetUrl) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      return res.end('Missing url parameter');
    }
    try {
      const ct = parsedUrl.searchParams.get('ct');
      const cid = parsedUrl.searchParams.get('cid');
      let sid = parsedUrl.searchParams.get('sid');
      if (!sid && ct && cid) {
        sid = `${ct}:${cid}`;
      }

      const u = new URL(targetUrl);
      const token = u.search.replace(/^\?/, '');

      if (sid && token) {
        const match = token.match(/\.(\d{10})-/);
        const expiryTime = match ? parseInt(match[1], 10) * 1000 : Date.now() + 3550 * 1000;
        this.registerIdlixSession({
          sid,
          contentType: ct,
          contentId: cid,
          streamUrl: targetUrl,
          token,
          expiryTime
        });
      }

      if (sid && this.idlixSessions.has(sid)) {
        const session = this.idlixSessions.get(sid);
        session.lastAccessTime = Date.now();
        if (Date.now() >= session.expiryTime - 30 * 1000) {
          try {
            await this.ensureFreshIdlixToken(sid);
            if (session.streamUrl) targetUrl = session.streamUrl;
          } catch (e) {}
        }
      }

      const sidParam = sid ? `&sid=${encodeURIComponent(sid)}` : '';
      const manifestText = await this.fetchRemoteText(targetUrl);
      const rewritten = manifestText.split(/\r?\n/).map(line => {
        const trimmed = line.trim();
        if (line.includes('URI="')) {
          return line.replace(/URI="([^"]+)"/, (m, rel) => {
            const subUrl = new URL(rel, targetUrl).href;
            return `URI="http://127.0.0.1:${this.port}/idlix-hls/playlist.m3u8?url=${encodeURIComponent(subUrl)}&token=${encodeURIComponent(token)}${sidParam}"`;
          });
        }
        if (trimmed && !trimmed.startsWith('#')) {
          const subUrl = new URL(trimmed, targetUrl).href;
          return `http://127.0.0.1:${this.port}/idlix-hls/playlist.m3u8?url=${encodeURIComponent(subUrl)}&token=${encodeURIComponent(token)}${sidParam}`;
        }
        return line;
      }).join('\n');

      res.writeHead(200, {
        'Content-Type': 'application/vnd.apple.mpegurl',
        'Access-Control-Allow-Origin': '*'
      });
      debugLog('MediaServer', `Master m3u8 HTTP 200 (sid=${sid || 'none'})`);
      res.end(rewritten);
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'text/plain' });
      }
      res.end(`Idlix master proxy error: ${err.message}`);
    }
  }

  async handleIdlixPlaylist(parsedUrl, req, res) {
    const subUrl = parsedUrl.searchParams.get('url');
    const sid = parsedUrl.searchParams.get('sid');
    let session = sid ? this.idlixSessions.get(sid) : null;
    if (session) {
      session.lastAccessTime = Date.now();
      if (Date.now() >= session.expiryTime - 30 * 1000) {
        try {
          await this.ensureFreshIdlixToken(sid);
        } catch (e) {
          console.warn('[MediaServer] Notice renewing token in playlist:', e.message);
        }
      }
    }
    const token = (session && session.token) || parsedUrl.searchParams.get('token') || '';
    if (!subUrl) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      return res.end('Missing url parameter');
    }
    try {
      const sep = subUrl.includes('?') ? '&' : '?';
      const fullUrl = token ? `${subUrl}${sep}${token}` : subUrl;
      const playlistText = await this.fetchRemoteText(fullUrl);

      const sidParam = sid ? `&sid=${encodeURIComponent(sid)}` : '';

      const rewritten = playlistText.split(/\r?\n/).map(line => {
        const trimmed = line.trim();
        if (line.startsWith('#EXT-X-MAP:URI="')) {
          return line.replace(/URI="([^"]+)"/, (m, uri) => {
            const abs = new URL(uri, subUrl).href;
            if (sid) {
              return `URI="http://127.0.0.1:${this.port}/idlix-hls/segment?url=${encodeURIComponent(abs)}${sidParam}"`;
            }
            const s = abs.includes('?') ? '&' : '?';
            return `URI="${abs}${token ? s + token : ''}"`;
          });
        }
        if (trimmed && !trimmed.startsWith('#')) {
          const abs = new URL(trimmed, subUrl).href;
          if (sid) {
            return `http://127.0.0.1:${this.port}/idlix-hls/segment?url=${encodeURIComponent(abs)}${sidParam}`;
          }
          const s = abs.includes('?') ? '&' : '?';
          return `${abs}${token ? s + token : ''}`;
        }
        return line;
      }).join('\n');

      res.writeHead(200, {
        'Content-Type': 'application/vnd.apple.mpegurl',
        'Access-Control-Allow-Origin': '*'
      });
      debugLog('MediaServer', `Sub-playlist m3u8 HTTP 200 (sid=${sid || 'none'})`);
      res.end(rewritten);
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'text/plain' });
      }
      res.end(`Idlix playlist proxy error: ${err.message}`);
    }
  }

  async handleIdlixSegment(parsedUrl, req, res) {
    const segUrl = parsedUrl.searchParams.get('url');
    const sid = parsedUrl.searchParams.get('sid');
    if (!segUrl) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      return res.end('Missing url parameter');
    }

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }

    let session = sid ? this.idlixSessions.get(sid) : null;
    if (session) {
      session.lastAccessTime = Date.now();
      if (Date.now() >= session.expiryTime - 30 * 1000) {
        try {
          await this.ensureFreshIdlixToken(sid);
        } catch (e) {
          console.warn('[MediaServer] Notice ensuring fresh token for segment:', e.message);
        }
      }
    }

    let currentToken = (session && session.token) || parsedUrl.searchParams.get('token') || '';

    const executeRequest = (retry = true) => {
      const sep = segUrl.includes('?') ? '&' : '?';
      const targetWithToken = currentToken ? `${segUrl}${sep}${currentToken}` : segUrl;
      const isHttps = targetWithToken.startsWith('https:');
      const client = isHttps ? require('https') : require('http');

      const headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Referer': 'https://z4.idlixku.com/',
        'Origin': 'https://z4.idlixku.com',
        'Accept': '*/*'
      };
      if (req.headers.range) {
        headers['Range'] = req.headers.range;
      }

      const upstreamReq = client.get(targetWithToken, { headers }, async (upstreamRes) => {
        // If 401 Unauthorized or 403 Forbidden and retry allowed, immediately refresh token and retry
        if ((upstreamRes.statusCode === 401 || upstreamRes.statusCode === 403) && retry && sid) {
          upstreamRes.resume();
          console.log(`[MediaServer] Segment returned HTTP ${upstreamRes.statusCode} for ${sid}, refreshing token immediately...`);
          try {
            const newToken = await this.refreshIdlixSessionToken(sid, true);
            if (newToken) {
              currentToken = newToken;
              return executeRequest(false);
            }
          } catch (renewErr) {
            console.warn('[MediaServer] Emergency token renewal failed:', renewErr.message);
          }
        }

        const forwardHeaders = {
          'Access-Control-Allow-Origin': '*'
        };
        if (upstreamRes.headers['content-type']) forwardHeaders['Content-Type'] = upstreamRes.headers['content-type'];
        if (upstreamRes.headers['content-length']) forwardHeaders['Content-Length'] = upstreamRes.headers['content-length'];
        if (upstreamRes.headers['content-range']) forwardHeaders['Content-Range'] = upstreamRes.headers['content-range'];
        if (upstreamRes.headers['accept-ranges']) forwardHeaders['Accept-Ranges'] = upstreamRes.headers['accept-ranges'];

        debugLog('MediaServer', `Segment HTTP ${upstreamRes.statusCode} (sid=${sid || 'none'}, bytes=${upstreamRes.headers['content-length'] || '?'})`);
        res.writeHead(upstreamRes.statusCode, forwardHeaders);
        upstreamRes.pipe(res);
      });

      upstreamReq.on('error', (err) => {
        if (!res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'text/plain' });
          res.end(`Segment fetch error: ${err.message}`);
        }
      });

      req.on('close', () => {
        if (!res.writableEnded) {
          upstreamReq.destroy();
        }
      });
    };

    executeRequest(true);
  }

  fetchRemoteText(url) {
    return new Promise((resolve, reject) => {
      const isHttps = url.startsWith('https:');
      const client = isHttps ? require('https') : require('http');
      client.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Referer': 'https://z4.idlixku.com/',
          'Accept': '*/*'
        }
      }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          return this.fetchRemoteText(res.headers.location).then(resolve).catch(reject);
        }
        if (res.statusCode >= 400) {
          return reject(new Error(`HTTP ${res.statusCode} from ${url}`));
        }
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => resolve(data));
      }).on('error', reject);
    });
  }

  /**
   * Proxy gambar komik dengan header Referer dinamis dan validasi SSRF
   */
  async handleImageProxy(parsedUrl, _req, res) {
    const targetUrl = parsedUrl.searchParams.get('url') || '';
    const referer = parsedUrl.searchParams.get('referer') || '';

    let target;
    try {
      target = new URL(targetUrl);
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end('Invalid URL');
      return;
    }

    if (!['http:', 'https:'].includes(target.protocol)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden protocol');
      return;
    }

    const host = target.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      (net.isIP(host) && isPrivateOrReservedIp(host))
    ) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden host');
      return;
    }

    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
    };
    if (referer && /^https?:\/\//i.test(referer)) {
      headers['Referer'] = referer;
    } else if (host.includes('desu.pics') || host.includes('desu.xxx') || host.includes('doujindesu')) {
      headers['Referer'] = 'https://doujin.desu.xxx/';
    } else if (host.includes('komiktap')) {
      headers['Referer'] = 'https://komiktap.info/';
    }

    const prefersDohFirst = host.includes('nhentai.net') ||
      host.includes('desu.xxx') ||
      host.includes('desu.pics') ||
      host.includes('doujindesu') ||
      host.includes('komiktap');

    try {
      let netFetch = null;
      try {
        const { net: electronNet, session: electronSession } = require('electron');
        if (electronSession && typeof electronSession.fromPartition === 'function') {
          if (host.includes('desu.xxx') || host.includes('desu.pics') || host.includes('doujindesu')) {
            netFetch = electronSession.fromPartition('persist:doujindesu').fetch.bind(electronSession.fromPartition('persist:doujindesu'));
          } else if (host.includes('nhentai.net')) {
            netFetch = electronSession.fromPartition('persist:nhentai').fetch.bind(electronSession.fromPartition('persist:nhentai'));
          }
        }
        if (!netFetch && electronNet && typeof electronNet.fetch === 'function') {
          netFetch = electronNet.fetch.bind(electronNet);
        }
      } catch (e) {}

      let upstream = null;
      let fetchError = null;
      if (prefersDohFirst) {
        try {
          const dohRes = await dohFetch(target.toString(), {
            headers,
            timeoutMs: 15000
          });
          if (dohRes && dohRes.ok) {
            upstream = dohRes;
          }
        } catch (err) {
          fetchError = err;
        }
      }

      if (!upstream) {
        const doFetch = netFetch || fetch;
        try {
          upstream = await doFetch(target.toString(), {
            headers,
            redirect: 'follow',
            signal: AbortSignal.timeout(15000)
          });
        } catch (err) {
          fetchError = err;
        }
      }

      // Fallback ke built-in 1.1.1.1 DoH jika koneksi terblokir DNS/TLS ISP atau mengembalikan HTML blokir
      const upstreamType = upstream ? String(upstream.headers.get('content-type') || '').toLowerCase() : '';
      if (!upstream || (!upstream.ok && upstream.status >= 400) || upstreamType.includes('text/html')) {
        try {
          const dohRes = await dohFetch(target.toString(), {
            headers,
            timeoutMs: 15000
          });
          if (dohRes && dohRes.ok) {
            upstream = dohRes;
            fetchError = null;
          }
        } catch (dohErr) {
          if (!upstream && !fetchError) fetchError = dohErr;
        }
      }

      if (!upstream) {
        throw fetchError || new Error('Upstream fetch failed');
      }

      if (!upstream.ok) {
        res.writeHead(upstream.status, { 'Content-Type': 'text/plain' });
        res.end(`Upstream HTTP ${upstream.status}`);
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      const arrayBuf = await upstream.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);

      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': buffer.length,
        'Cache-Control': 'public, max-age=3600',
        'Access-Control-Allow-Origin': '*'
      });
      res.end(buffer);
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'text/plain' });
        res.end(`Image proxy failed: ${err.message}`);
      }
    }
  }

  validatePublicHttpUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch (e) {
      return null;
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      (net.isIP(host) && isPrivateOrReservedIp(host))
    ) {
      return null;
    }
    return parsed;
  }

  fetchLk21Text(url, referer = 'https://playcdn.de/', origin = 'https://playcdn.de') {
    const { execFile } = require('child_process');
    return new Promise((resolve, reject) => {
      const args = [
        '-sSL',
        '--compressed',
        '-m', '20',
        '-w', '\n__HTTP_CODE__:%{http_code}',
        '-H', 'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        '-H', 'Accept: */*'
      ];
      if (referer && /^https?:\/\//i.test(referer)) args.push('-H', `Referer: ${referer}`);
      if (origin && /^https?:\/\//i.test(origin)) args.push('-H', `Origin: ${origin}`);
      args.push(url);

      execFile('curl.exe', args, { maxBuffer: 5 * 1024 * 1024 }, (err, stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        const marker = '\n__HTTP_CODE__:';
        const idx = stdout.lastIndexOf(marker);
        let status = 200;
        let body = stdout;
        if (idx !== -1) {
          status = parseInt(stdout.slice(idx + marker.length).trim(), 10) || 200;
          body = stdout.slice(0, idx);
        }
        if (status >= 400) {
          return reject(new Error(`HTTP ${status} from ${url}`));
        }
        resolve(body);
      });
    });
  }

  async handleLk21Playlist(parsedUrl, _req, res) {
    const rawUrl = parsedUrl.searchParams.get('url');
    const referer = parsedUrl.searchParams.get('ref') || 'https://playcdn.de/';
    const origin = parsedUrl.searchParams.get('org') || 'https://playcdn.de';
    const target = this.validatePublicHttpUrl(rawUrl);

    if (!target) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      return res.end('Invalid or forbidden playlist URL');
    }

    try {
      const targetStr = target.toString();
      const playlistText = await this.fetchLk21Text(targetStr, referer, origin);
      const isMaster = playlistText.includes('#EXT-X-STREAM-INF');
      const refQ = `&ref=${encodeURIComponent(referer)}&org=${encodeURIComponent(origin)}`;

      const rewritten = playlistText.split(/\r?\n/).map(line => {
        const trimmed = line.trim();
        if (line.includes('URI="')) {
          return line.replace(/URI="([^"]+)"/, (_m, uri) => {
            const abs = new URL(uri, targetStr).href;
            const endpoint = isMaster ? 'playlist.m3u8' : 'segment';
            return `URI="http://127.0.0.1:${this.port}/lk21-hls/${endpoint}?url=${encodeURIComponent(abs)}${refQ}"`;
          });
        }
        if (trimmed && !trimmed.startsWith('#')) {
          const abs = new URL(trimmed, targetStr).href;
          const endpoint = (isMaster || abs.includes('.m3u8')) ? 'playlist.m3u8' : 'segment';
          return `http://127.0.0.1:${this.port}/lk21-hls/${endpoint}?url=${encodeURIComponent(abs)}${refQ}`;
        }
        return line;
      }).join('\n');

      res.writeHead(200, {
        'Content-Type': 'application/vnd.apple.mpegurl',
        'Access-Control-Allow-Origin': '*'
      });
      res.end(rewritten);
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'text/plain' });
      }
      res.end(`LK21 playlist proxy error: ${err.message}`);
    }
  }

  async handleLk21Segment(parsedUrl, req, res) {
    const rawUrl = parsedUrl.searchParams.get('url');
    const referer = parsedUrl.searchParams.get('ref') || 'https://playcdn.de/';
    const origin = parsedUrl.searchParams.get('org') || 'https://playcdn.de';
    const target = this.validatePublicHttpUrl(rawUrl);

    if (!target) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      return res.end('Invalid or forbidden segment URL');
    }

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }

    const targetStr = target.toString();
    const isHttps = target.protocol === 'https:';
    const client = isHttps ? require('https') : require('http');

    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept': '*/*'
    };
    if (referer && /^https?:\/\//i.test(referer)) headers['Referer'] = referer;
    if (origin && /^https?:\/\//i.test(origin)) headers['Origin'] = origin;
    if (req.headers.range) headers['Range'] = req.headers.range;

    const upstreamReq = client.get(targetStr, { headers }, (upstreamRes) => {
      const forwardHeaders = {
        'Access-Control-Allow-Origin': '*'
      };
      const isPictOrTs = /\.(pict|ts)(\?|$)/i.test(targetStr);
      const rawContentType = String(upstreamRes.headers['content-type'] || '').toLowerCase();
      if (isPictOrTs || rawContentType.startsWith('image/') || !rawContentType) {
        forwardHeaders['Content-Type'] = 'video/mp2t';
      } else {
        forwardHeaders['Content-Type'] = upstreamRes.headers['content-type'];
      }
      if (upstreamRes.headers['content-length']) forwardHeaders['Content-Length'] = upstreamRes.headers['content-length'];
      if (upstreamRes.headers['content-range']) forwardHeaders['Content-Range'] = upstreamRes.headers['content-range'];
      if (upstreamRes.headers['accept-ranges']) forwardHeaders['Accept-Ranges'] = upstreamRes.headers['accept-ranges'];

      res.writeHead(upstreamRes.statusCode, forwardHeaders);
      upstreamRes.pipe(res);
    });

    upstreamReq.on('error', (err) => {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'text/plain' });
        res.end(`LK21 segment fetch error: ${err.message}`);
      }
    });

    req.on('close', () => {
      if (!res.writableEnded) {
        upstreamReq.destroy();
      }
    });
  }

  handleLk21Embed(parsedUrl, res) {
    const rawUrl = parsedUrl.searchParams.get('url');
    const target = this.validatePublicHttpUrl(rawUrl);

    if (!target) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      return res.end('Invalid or forbidden embed URL');
    }

    const escaped = target.toString()
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    res.end(
      `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;width:100%;height:100%;background:#000;overflow:hidden}iframe{position:fixed;inset:0;width:100%;height:100%;border:0;background:#000}</style></head><body><iframe src="${escaped}" allowfullscreen allow="autoplay; fullscreen; encrypted-media"></iframe></body></html>`
    );
  }

  /**
   * Parse Mega.nz fileId and decryption key from embed/file URL
   */
  parseMegaUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    const m = rawUrl.match(/mega\.(?:nz|co\.nz)\/(?:embed|file)\/([a-zA-Z0-9_-]+)#([a-zA-Z0-9_-]+)/i) ||
              rawUrl.match(/mega\.(?:nz|co\.nz)\/#!([a-zA-Z0-9_-]+)!([a-zA-Z0-9_-]+)/i);
    if (!m) return null;
    return { fileId: m[1], keyB64: m[2] };
  }

  async resolveMegaMetadata(fileId, keyB64) {
    const cached = this.megaCache.get(fileId);
    if (cached && (Date.now() - cached.ts) < 10 * 60 * 1000) {
      return cached;
    }

    const apiRes = await fetch('https://g.api.mega.co.nz/cs?id=1', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([{ a: 'g', g: 1, p: fileId }]),
      signal: AbortSignal.timeout(8000)
    });
    if (!apiRes.ok) throw new Error(`Mega API HTTP ${apiRes.status}`);
    const json = await apiRes.json();
    const info = Array.isArray(json) ? json[0] : null;
    if (!info || typeof info === 'number' || !info.g || !info.s) {
      throw new Error(`Mega file tidak tersedia (code: ${typeof info === 'number' ? info : 'unknown'})`);
    }

    const keyBuf = Buffer.from(keyB64.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    if (keyBuf.length < 24) throw new Error('Mega key tidak valid');
    const aesKey = Buffer.alloc(16);
    for (let i = 0; i < 16; i++) {
      aesKey[i] = keyBuf[i] ^ (keyBuf[i + 16] || 0);
    }
    const nonce = Buffer.alloc(8);
    keyBuf.copy(nonce, 0, 16, 24);

    const meta = { g: info.g, s: Number(info.s), aesKey, nonce, ts: Date.now() };
    this.megaCache.set(fileId, meta);
    return meta;
  }

  /**
   * Stream & dekripsi AES-128-CTR file Mega.nz secara langsung dengan dukungan HTTP Range seeking
   */
  async handleMegaStream(parsedUrl, req, res) {
    const rawUrl = parsedUrl.searchParams.get('url');
    const parsedMega = this.parseMegaUrl(rawUrl);
    if (!parsedMega) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      return res.end('Invalid Mega.nz URL');
    }

    try {
      const meta = await this.resolveMegaMetadata(parsedMega.fileId, parsedMega.keyB64);
      const totalSize = meta.s;

      if (req.method === 'HEAD') {
        res.writeHead(200, {
          'Content-Type': 'video/mp4',
          'Content-Length': String(totalSize),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store'
        });
        return res.end();
      }

      let start = 0;
      let end = totalSize - 1;
      const rangeHeader = req.headers.range;
      let isRange = false;

      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
        if (match) {
          isRange = true;
          start = match[1] ? parseInt(match[1], 10) : 0;
          end = match[2] ? Math.min(parseInt(match[2], 10), totalSize - 1) : totalSize - 1;
          if (start >= totalSize || start > end) {
            res.writeHead(416, { 'Content-Range': `bytes */${totalSize}` });
            return res.end();
          }
        }
      }

      // Selaraskan offset ke batas blok AES 16-byte
      const blockIndex = BigInt(Math.floor(start / 16));
      const alignedStart = Number(blockIndex * 16n);
      let skipBytes = start - alignedStart;

      const iv = Buffer.alloc(16, 0);
      meta.nonce.copy(iv, 0, 0, 8);
      iv.writeBigUInt64BE(blockIndex, 8);

      const decipher = crypto.createDecipheriv('aes-128-ctr', meta.aesKey, iv);

      const targetCdnUrl = new URL(meta.g);
      const client = targetCdnUrl.protocol === 'https:' ? require('https') : require('http');

      const upstreamReq = client.request(targetCdnUrl, {
        method: 'GET',
        headers: {
          'Range': `bytes=${alignedStart}-${end}`,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      }, (upstreamRes) => {
        if (upstreamRes.statusCode >= 400) {
          this.megaCache.delete(parsedMega.fileId);
          if (!res.headersSent) {
            res.writeHead(upstreamRes.statusCode, { 'Content-Type': 'text/plain' });
          }
          return res.end(`Mega CDN HTTP ${upstreamRes.statusCode}`);
        }

        const contentLength = end - start + 1;
        const respHeaders = {
          'Content-Type': 'video/mp4',
          'Accept-Ranges': 'bytes',
          'Content-Length': String(contentLength),
          'Cache-Control': 'no-store'
        };
        if (isRange) {
          respHeaders['Content-Range'] = `bytes ${start}-${end}/${totalSize}`;
        }

        res.writeHead(isRange ? 206 : 200, respHeaders);

        upstreamRes.on('data', (chunk) => {
          let dec = decipher.update(chunk);
          if (skipBytes > 0) {
            if (dec.length <= skipBytes) {
              skipBytes -= dec.length;
              return;
            }
            dec = dec.subarray(skipBytes);
            skipBytes = 0;
          }
          if (!res.writableEnded && dec.length > 0) {
            if (!res.write(dec)) {
              upstreamRes.pause();
              res.once('drain', () => upstreamRes.resume());
            }
          }
        });

        upstreamRes.on('end', () => {
          try {
            const tail = decipher.final();
            if (tail && tail.length > 0 && !res.writableEnded) {
              res.write(tail);
            }
          } catch (_) {}
          if (!res.writableEnded) res.end();
        });

        upstreamRes.on('error', () => {
          if (!res.writableEnded) res.end();
        });
      });

      upstreamReq.on('error', (err) => {
        if (!res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'text/plain' });
        }
        if (!res.writableEnded) res.end(`Mega upstream error: ${err.message}`);
      });

      req.on('close', () => {
        upstreamReq.destroy();
      });

      upstreamReq.end();
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'text/plain' });
      }
      if (!res.writableEnded) res.end(`Mega stream error: ${err.message}`);
    }
  }
}

module.exports = new MediaServer();

