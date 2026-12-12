import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/worker.js" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "friday-tunes",
    compatibilityDate: "2026-12-08",
    entrypoint,
    assets: { runWorkerFirst: ["/api/*"] },
    exports: { Archive: exports.durableObject({ storage: "sqlite" }) },
    env: { OPENAI_API_KEY: bindings.secret() },
  },
});
