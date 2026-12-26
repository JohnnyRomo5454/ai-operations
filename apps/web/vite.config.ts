import { defineConfig } from 'vite';

/**
 * Two pages with the same screens. `index.html` is the demo, whole inside the page. `office.html` is the one of the server:
 * `vite build --mode office`. To work on it, `vite --mode office` with the server open on its port.
 */
export default defineConfig(({ mode }) => {
  const office = mode === 'office';
  const server = process.env['OFFICE'] ?? 'http://localhost:8080';
  return {
    // Any folder: the page never assumes where it lives.
    base: './',
    oxc: { jsx: { runtime: 'automatic' } },
    server: { proxy: { '/api': server, '/c/': server, '/c.css': server } },
    build: { target: 'es2022', assetsInlineLimit: 0, modulePreload: { polyfill: false }, outDir: office ? 'dist-office' : 'dist', rolldownOptions: { input: office ? 'office.html' : 'index.html' } },
  };
});
