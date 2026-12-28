import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import path from 'node:path';

const web = path.resolve(import.meta.dirname, 'web');
export default defineConfig({
  root: web, publicDir: 'public', plugins: [svelte({ onwarn: (w, next) => { if (!/^(class_directive|const_tag)_deprecated$/.test(w.code)) next(w); } })],
  build: { outDir: '../dist', emptyOutDir: true, modulePreload: { polyfill: false }, assetsInlineLimit: 0, rollupOptions: { input: ['portal', 'admin', 'enroll'].map((n) => path.join(web, `${n}.html`)) } },
});
