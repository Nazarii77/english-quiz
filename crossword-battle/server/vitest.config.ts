import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [cloudflareTest({
    wrangler: { configPath: "./wrangler.jsonc" },
    miniflare: { bindings: {
      FRONTEND_ORIGIN: "https://crossword-test.netlify.app",
      ADMIN_PASSWORD: crypto.randomUUID(),
    } },
  })],
});
