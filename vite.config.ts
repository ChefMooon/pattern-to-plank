import path from "path"
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { tanstackRouter } from "@tanstack/router-plugin/vite"
import { updatesContentPlugin } from './vite-plugins/updates-content.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [tanstackRouter({ autoCodeSplitting: true }), react(), updatesContentPlugin()],
  server: {
    port: 5185,
  },
  preview: {
    port: 4185,
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
})
