// @ts-check
import { defineConfig } from 'astro/config';

// Static output only — no backend, no SSR, no payment.
export default defineConfig({
  output: 'static',
  site: 'https://insectspecimen.com',
  trailingSlash: 'ignore',
  build: {
    format: 'directory',
    assets: '_astro',
  },
  devToolbar: { enabled: false },
});
