import { defineConfig } from 'vite';

export default defineConfig({
  // Any folder: the page never assumes where it lives.
  base: './',
  oxc: { jsx: { runtime: 'automatic' } },
  build: { target: 'es2022', assetsInlineLimit: 0, modulePreload: { polyfill: false } },
});
