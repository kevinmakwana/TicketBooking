import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    fileParallelism: true,
    /** Shared DB state in integration tests requires ordered execution within a file. */
    sequence: { concurrent: false },
  },
});
