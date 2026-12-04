import { defineConfig } from 'astro/config';

// Static output only. The built files are served by an assets-only Cloudflare
// Worker (wrangler.jsonc): no adapter and no server code.
export default defineConfig({
  site: 'https://shiva-thapa.com.np',
  output: 'static',
  // `/about`, never `/about/`: Cloudflare's `drop-trailing-slash` handling
  // serves `about.html` at `/about`, which `build.format: 'file'` produces.
  trailingSlash: 'never',
  build: {
    format: 'file',
  },
});
