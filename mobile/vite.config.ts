import { defineConfig, Plugin } from 'vite';
import { execFile } from 'child_process';

function curlFilmProxyPlugin(): Plugin {
  const COOKIES = 'has_session=1; has_access=1; did=4449a8022e6f44629f720188b567757b; refresh_recovery=FUc7WbghiYaNg0WJtD9lyhBU4lDqvpc9HXn_t5xwfMU; refresh_token=iLY6NpcG9KNgjW-QJLnIF3k0zKCcKKTlo6rLiJgVkaU';
  const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
  const BASE_URL = 'https://z2.idlixku.com';
  const MATURE_COMIC_BASE = 'https://komiktap.info';
  const MATURE_RESOLVE_IP = '192.124.249.160';

  return {
    name: 'curl-film-proxy',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url) return next();
        const normalizedUrl = req.url.replace(/^\/+/, '/');

        // Proxy khusus Komik Alternatif Dewasa (Komiktap) dengan Cloudflare IP resolve bypass
        if (normalizedUrl.startsWith('/proxy-komiktap')) {
          const rawSubPath = normalizedUrl.replace(/^\/proxy-komiktap/, '') || '/';
          const targetUrl = rawSubPath.startsWith('http')
            ? rawSubPath
            : `${MATURE_COMIC_BASE}${rawSubPath.startsWith('/') ? '' : '/'}${rawSubPath}`;

          const args = [
            '-s',
            '-L',
            '-m', '25',
            '-A', USER_AGENT,
            '-H', `Referer: ${MATURE_COMIC_BASE}/`,
            '-H', 'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
            '-H', 'Accept-Language: id,en-US;q=0.9,en;q=0.8',
            '--resolve', `komiktap.info:443:${MATURE_RESOLVE_IP}`,
            targetUrl
          ];

          execFile('curl.exe', args, { maxBuffer: 15 * 1024 * 1024 }, (err, stdout) => {
            if (err) {
              res.statusCode = 502;
              res.setHeader('Content-Type', 'text/plain; charset=utf-8');
              res.end(`Komiktap Proxy Error: ${err.message}`);
              return;
            }

            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.end(stdout);
          });
          return;
        }

        if (!normalizedUrl.startsWith('/proxy-film')) {
          return next();
        }

        const rawSubPath = normalizedUrl.replace(/^\/proxy-film/, '');
        const targetUrl = rawSubPath.startsWith('http')
          ? rawSubPath
          : `${BASE_URL}${rawSubPath.startsWith('/api') ? '' : '/api'}${rawSubPath}`;

        const method = req.method || 'GET';
        const chunks: Buffer[] = [];

        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => {
          const bodyBuffer = Buffer.concat(chunks);
          const bodyStr = bodyBuffer.toString('utf8');

          const args = [
            '-s',
            '-L',
            '-m', '20',
            '-A', USER_AGENT,
            '-H', `Referer: ${BASE_URL}/`,
            '-H', 'Accept: application/json, text/plain, */*',
            '-H', 'Accept-Language: id,en-US;q=0.9,en;q=0.8',
            '--resolve', 'z2.idlixku.com:443:104.26.4.185',
            '-b', COOKIES
          ];

          if (method === 'POST') {
            args.push('-X', 'POST');
            args.push('-H', 'Content-Type: application/json');
            if (bodyStr) {
              args.push('-d', bodyStr);
            }
          }

          args.push(targetUrl);

          execFile('curl.exe', args, { maxBuffer: 10 * 1024 * 1024 }, (err, stdout) => {
            if (err) {
              res.statusCode = 502;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: err.message }));
              return;
            }

            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.end(stdout);
          });
        });
      });
    }
  };
}

function mediaStreamProxyPlugin(): Plugin {
  return {
    name: 'media-stream-proxy',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url) return next();

        if (req.url.startsWith('/proxy-embed')) {
          const parsed = new URL(req.url, 'http://localhost');
          const targetUrl = parsed.searchParams.get('url');
          if (!targetUrl) return next();

          try {
            const referer = targetUrl.includes('yourupload') ? 'https://www.yourupload.com/' :
              targetUrl.includes('vidhide') ? 'https://odvidhide.com/' :
              targetUrl.includes('otakudesu') ? 'https://otakudesu.blog/' :
              targetUrl.includes('idlix') ? 'https://z2.idlixku.com/' : '';

            const upstream = await fetch(targetUrl, {
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                ...(referer ? { 'Referer': referer } : {})
              }
            });

            const html = await upstream.text();
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.end(html);
          } catch (err: any) {
            res.statusCode = 502;
            res.end(`Embed Proxy Error: ${err.message}`);
          }
          return;
        }

        if (req.url.startsWith('/proxy-media')) {
          const parsed = new URL(req.url, 'http://localhost');
          const targetUrl = parsed.searchParams.get('url');
          if (!targetUrl) return next();

          try {
            const referer = (targetUrl.includes('majorplay') || targetUrl.includes('idlixku') || targetUrl.includes('/v/z')) ? 'https://z2.idlixku.com/' :
              (targetUrl.includes('yourupload') || targetUrl.includes('vidcache')) ? 'https://www.yourupload.com/' :
              (targetUrl.includes('vidhide') || targetUrl.includes('dramiyos')) ? 'https://odvidhide.com/' :
              targetUrl.includes('desustream') ? 'https://otakudesu.blog/' : '';

            const reqHeaders: Record<string, string> = {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
            };
            if (referer) {
              reqHeaders['Referer'] = referer;
              reqHeaders['Origin'] = referer.replace(/\/+$/, '');
            }
            if (req.headers.range) {
              reqHeaders['Range'] = req.headers.range as string;
            }

            const upstream = await fetch(targetUrl, {
              headers: reqHeaders
            });

            res.statusCode = upstream.status;
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Access-Control-Allow-Headers', '*');
            res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');

            const contentType = upstream.headers.get('content-type');
            if (contentType) res.setHeader('Content-Type', contentType);
            const contentRange = upstream.headers.get('content-range');
            if (contentRange) res.setHeader('Content-Range', contentRange);
            const acceptRanges = upstream.headers.get('accept-ranges');
            if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
            const contentLength = upstream.headers.get('content-length');
            if (contentLength) res.setHeader('Content-Length', contentLength);

            // Jika m3u8 playlist, tulis ulang chunk link dan sub-playlist URI ke proxy-media agar request chunk tidak kena 403
            if (contentType && (contentType.includes('mpegurl') || targetUrl.includes('.m3u8'))) {
              const text = await upstream.text();
              const baseUrlObj = new URL(targetUrl);
              const lines = text.split('\n');
              const rewritten = lines.map(line => {
                const trimmed = line.trim();
                if (trimmed.includes('URI="')) {
                  return line.replace(/URI="([^"]+)"/, (_, rel) => {
                    const abs = new URL(rel, baseUrlObj.href).href;
                    return `URI="/proxy-media?url=${encodeURIComponent(abs)}"`;
                  });
                }
                if (!trimmed || trimmed.startsWith('#')) return line;
                const absoluteChunkUrl = new URL(trimmed, baseUrlObj.href).href;
                return `/proxy-media?url=${encodeURIComponent(absoluteChunkUrl)}`;
              }).join('\n');
              res.end(rewritten);
              return;
            }

            if (upstream.body) {
              const reader = upstream.body.getReader();
              const pump = async () => {
                const { done, value } = await reader.read();
                if (done) {
                  res.end();
                  return;
                }
                res.write(Buffer.from(value));
                await pump();
              };
              await pump();
            } else {
              res.end();
            }
          } catch (err: any) {
            if (!res.headersSent) {
              res.statusCode = 502;
              res.end(`Media Proxy Error: ${err.message}`);
            }
          }
          return;
        }

        next();
      });
    }
  };
}

export default defineConfig({
  root: './',
  base: './',
  plugins: [curlFilmProxyPlugin(), mediaStreamProxyPlugin()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    minify: 'esbuild'
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/proxy-anime': {
        target: 'https://otakudesu.blog',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/proxy-anime/, ''),
        headers: {
          'Referer': 'https://otakudesu.blog/'
        }
      },
      '/proxy-donghua': {
        target: 'https://anichin.ro',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/proxy-donghua/, ''),
        headers: {
          'Referer': 'https://anichin.ro/'
        }
      },
      '/proxy-komik': {
        target: 'https://bacakomik.my',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/proxy-komik/, ''),
        headers: {
          'Referer': 'https://bacakomik.my/'
        }
      }
    }
  }
});
