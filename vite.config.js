import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Libraries go in their own files, apart from the app's code. They rarely change, so after a
// deploy browsers keep them cached and only download the (small) app code again.
function vendorChunk(id) {
  if (!id.includes('node_modules')) return undefined;
  if (id.includes('@firebase/firestore') || id.includes('firebase/firestore')) return 'firestore';
  if (id.includes('@firebase/auth') || id.includes('firebase/auth')) return 'auth';
  // Only bank linking uses it, and it's loaded on demand.
  if (id.includes('@firebase/functions') || id.includes('firebase/functions')) return 'functions';
  if (id.includes('firebase') || id.includes('@firebase') || id.includes('idb') || id.includes('tslib')) return 'firebase';
  if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|cookie|set-cookie-parser)[\\/]/.test(id)) return 'react';
  return 'vendor';
}

export default defineConfig({
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: { manualChunks: vendorChunk },
    },
  },
});
