import { defineConfig } from 'vite';

export default defineConfig({
  root: './',
  base: './',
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
      '/proxy-film': {
        target: 'https://z2.idlixku.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/proxy-film/, ''),
        headers: {
          'Referer': 'https://z2.idlixku.com/'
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
