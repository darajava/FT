import { cloudflare } from "@cloudflare/vite-plugin";

export default {
  plugins: [cloudflare()],
  environments: { client: { build: { rolldownOptions: { input: ["index.html", "admin/index.html"] } } } },
};
