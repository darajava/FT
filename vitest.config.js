import { cloudflareTest } from "@cloudflare/vitest-plugin";

export default {
  plugins: [cloudflareTest({ config: true, miniflare: { bindings: { OPENAI_API_KEY: "test" } } })],
};
