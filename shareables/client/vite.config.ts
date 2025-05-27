import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    include: ['react-router-dom'], // Explicitly include react-router-dom
    force: true, // Force dependency optimization
  },
});