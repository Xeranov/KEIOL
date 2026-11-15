import { defineConfig, Plugin } from 'vite';
import { execFile } from 'child_process';

function curlFilmProxyPlugin(): Plugin {
  const COOKIES = 'has_session=1; has_access=1; did=4449a8022e6f44629f720188b567757b; refresh_recovery=FUc7WbghiYaNg0WJtD9lyhBU4lDqvpc9HXn_t5xwfMU; refresh_token=iLY6NpcG9KNgjW-QJLnIF3k0zKCcKKTlo6rLiJgVkaU';
  const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
  const BASE_URL = 'https://z2.idlixku.com';

  return {
    name: 'curl-film-proxy',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url || !req.url.startsWith('/proxy-film')) {
          return next();
        }

        const rawSubPath = req.url.replace(/^\/proxy-film/, '');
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

export default defineConfig({
  root: './',
  base: './',
  plugins: [curlFilmProxyPlugin()],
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
