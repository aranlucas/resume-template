import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  tsconfig: "./jsconfig.json",
  test: {
    include: ["test/**/*.test.mjs"],
    // Compiler harnesses change PATH and execute ordered filesystem operations.
    fileParallelism: false,
    testTimeout: 60_000,
  },
});
