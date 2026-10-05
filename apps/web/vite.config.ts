import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'AgriTech ERP',
        short_name: 'AgriTech',
        description: 'Sistema de gestión ganadera',
        lang: 'es',
        theme_color: '#16a34a',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Precache solo el app shell estático (assets fingerprinted por Vite)
        // más las fotos del diseño móvil (public/movil, ~180 KB en total): sin
        // ellas el encabezado del Panel, Entrar y RFID sale con un hueco gris
        // justo cuando se abre la app sin señal en el potrero.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff,woff2}', 'movil/*.jpg'],
        // agro_hero_bg.png (~960 KB) solo se ve en escritorio (Entrar a lo
        // ancho y la foto del Panel, ambas ocultas en el celular). Precachearla
        // le costaba casi 1 MB de datos a cada teléfono al instalar la app.
        globIgnores: ['agro_hero_bg.png'],
        // Navegaciones offline -> sirve el shell SPA, salvo /api (debe ir siempre a red)
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api/, /^\/video/],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        // SIN runtimeCaching de /api: las peticiones autenticadas (Bearer + refresh
        // cookie) nunca pasan por el SW, así no se sirven tokens/datos en caché.
        // El offline de datos se maneja explícitamente con IndexedDB (card 70).
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@agrotech/shared': path.resolve(__dirname, '../../packages/shared/src'),
    },
  },
  server: {
    port: 5173,
    // Recarga en vivo en el teléfono a través del túnel https (scripts/ios-dev.sh):
    // el navegador del teléfono abre el websocket de HMR contra el 443 del túnel,
    // no contra el puerto local de Vite.
    ...(process.env.VITE_HMR_CLIENT_PORT
      ? { hmr: { clientPort: Number(process.env.VITE_HMR_CLIENT_PORT) } }
      : {}),
    // El túnel entra con Host *.trycloudflare.com y Vite rechaza los hosts que
    // no conoce (protección contra DNS rebinding). Solo se abre si se pide.
    ...(process.env.VITE_ALLOWED_HOSTS
      ? { allowedHosts: process.env.VITE_ALLOWED_HOSTS.split(',').map((h) => h.trim()) }
      : {}),
    proxy: {
      '/api': { target: 'http://localhost:3000', changeOrigin: true },
    },
  },
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks: {
          charts: ['recharts'],
          radix: [
            '@radix-ui/react-avatar',
            '@radix-ui/react-collapsible',
            '@radix-ui/react-dialog',
            '@radix-ui/react-dropdown-menu',
            '@radix-ui/react-separator',
            '@radix-ui/react-slot',
            '@radix-ui/react-switch',
            '@radix-ui/react-tooltip',
          ],
          react: ['react', 'react-dom', 'react-router-dom'],
          tanstack: ['@tanstack/react-query', '@tanstack/react-virtual'],
          forms: ['react-hook-form', '@hookform/resolvers', 'zod'],
          dnd: ['@dnd-kit/core', '@dnd-kit/sortable', '@dnd-kit/utilities'],
          icons: ['lucide-react'],
          utils: ['axios', 'zustand', 'clsx', 'class-variance-authority', 'tailwind-merge', 'class-validator'],
        },
      },
    },
  },
});
