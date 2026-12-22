import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // Next resolves this itself. Tests run on the server side of the line anyway.
      "server-only": fileURLToPath(new URL("./tests/server-only.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    // Files share one server when TEST_DATABASE_URL is set, so they take turns.
    fileParallelism: !process.env.TEST_DATABASE_URL,
  },
});
