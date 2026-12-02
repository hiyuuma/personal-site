import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import mdx from '@astrojs/mdx';

export default defineConfig({
  site: 'https://applied-knowledge-studio.pages.dev',
  output: 'static',
  integrations: [mdx(), sitemap()],
});
