import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://applied-knowledge-studio.pages.dev',
  output: 'static',
  integrations: [sitemap()],
});
