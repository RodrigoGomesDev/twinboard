import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/twinboard/',
  plugins: [react()],
  server: { port: 5191 },
  preview: { port: 4191 },
});
