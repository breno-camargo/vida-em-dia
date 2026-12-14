import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ }]
        }
      }
    }
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icons/*.png'],
      manifest: {
        name: 'Vida em Dia',
        short_name: 'Vida em Dia',
        lang: 'pt-BR',
        description: 'Seu espaço pessoal de treino, alimentação e evolução.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        // Só vale no Android com o app instalado. iOS e navegador ignoram: não
        // confie nisto para travar a orientação da tela.
        orientation: 'portrait',
        theme_color: '#101714',
        background_color: '#101714',
        icons: [
          { src: '/icons/icone-claro-final-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icone-claro-final-512.png', sizes: '512x512', type: 'image/png' },
          // O maskable era o mesmo arquivo do ícone normal: o logo ocupa ~73%
          // da arte, quase encostando no limite de 80% da zona de segurança, e
          // as máscaras do Android cortam o que passar disso. Este arquivo tem
          // o logo reduzido para ~58% sobre fundo opaco de borda a borda.
          { src: '/icons/icone-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,ico,woff2}'],
        navigateFallback: '/index.html'
      }
    })
  ]
})
