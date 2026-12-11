import { defineConfig, Plugin } from 'vite';
import { configDefaults } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { APP } from './src/appConfig';

// Fills %APP_...% placeholders in index.html, privacy.html and terms.html from src/appConfig.ts.
function appValues(): Plugin {
  const notSet = (what: string) => `[${what} not set]`;
  const values: Record<string, string> = {
    APP_NAME: APP.name,
    APP_OPERATOR: APP.operator || notSet('operator'),
    APP_SUPPORT_EMAIL: APP.supportEmail || notSet('support email'),
    APP_DATA_REGION: APP.dataRegion || notSet('data region'),
    APP_LEGAL_UPDATED: APP.legalUpdated,
  };
  return {
    name: 'app-values',
    transformIndexHtml(html) {
      return html.replace(/%(APP_[A-Z_]+)%/g, (m, k) => values[k] ?? m);
    },
    buildStart() {
      const missing = ['operator', 'supportEmail', 'dataRegion'].filter((k) => !(APP as any)[k]);
      if (missing.length) this.warn(`src/appConfig.ts: ${missing.join(', ')} not set; the legal pages show placeholders.`);
    },
  };
}

// base './' keeps the build working both at a domain root and under /spliteasy/ on GitHub Pages.
export default defineConfig({
  base: './',
  plugins: [react(), appValues()],
  build: {
    rollupOptions: { input: { main: 'index.html', privacy: 'privacy.html', terms: 'terms.html' } },
  },
  test: { exclude: [...configDefaults.exclude, 'rules/**'] },
});
