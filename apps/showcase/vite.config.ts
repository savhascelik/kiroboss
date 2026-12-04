import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 5178, strictPort: false },
  preview: { port: 5179 },
  build: {
    outDir: 'dist',
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    // One module script, like the extension webview will load.
    modulePreload: false,
  },
});
