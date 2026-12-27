import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// The browser talks to Vite; /api, /ws and /health are proxied to FastAPI.
// xfwd passes the device's address on, so the backend can tell this laptop from a phone on the Wi-Fi.
const api = `127.0.0.1:${process.env.AURORA_API_PORT ?? 8000}` // the browser tests use a free port
const proxy = {
  '/api': { target: `http://${api}`, xfwd: true },
  '/health': { target: `http://${api}`, xfwd: true },
  '/ws': { target: `ws://${api}`, ws: true, xfwd: true },
}

export default defineConfig({
  plugins: [react()],
  server: { proxy, host: true }, // also on the network, for phones; the backend's switch decides who may use it
  preview: { proxy }, // the production build is checked end to end with the same wiring
  test: { exclude: ['e2e/**', 'node_modules/**', 'dist-validator/**'], environment: 'jsdom', globals: true, setupFiles: ['./src/test-setup.ts'], testTimeout: 20_000 /* axe sweeps are slow when every file runs at once */ },
})
