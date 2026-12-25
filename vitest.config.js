import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["tests/unit/**/*.test.js"] } },
      {
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.js"],
          globalSetup: ["tests/integration/global-setup.js"],
          setupFiles: ["tests/integration/env.js"],
          fileParallelism: false,
        },
      },
    ],
  },
});
