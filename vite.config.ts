import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react()],
  ssr: { resolve: { externalConditions: ['node', 'module-sync'] } },
  build: { copyPublicDir: !isSsrBuild, assetsInlineLimit: 0, outDir: 'dist/client' },
  server: {
    fs: {
      strict: true,
      deny: [
        '.env',
        '.env.*',
        '**/.local*/**',
        '**/.tmp/**',
        '**/docs/**',
        '**/scripts/**',
        '**/tests/**',
        '**/supabase/**',
        '**/backups/**',
        '**/photos/**',
        '**/server/**',
        '**/data/**',
        '**/*.{crt,pem}',
        '**/.git/**',
      ],
    },
  },
}))
