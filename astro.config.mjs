import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://JEBUS-EL-GRANDE.github.io',
  base: '/ForMusica/',
  vite: {
    optimizeDeps: {
      include: ['three', 'gsap'],
    },
  },
});

