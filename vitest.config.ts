import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 30000,
    env: {
      DISABLE_AUTO_SEED: "1",
      DATA_DIR: path.join("/tmp", "ds-vitest-default"),
      PIN_SALT: "test-pin-salt",
      SESSION_SECRET: "test-session-secret",
      HOUSECALL_PRO_WEBHOOK_SECRET: "whsec_test",
      ADMIN_PASSWORD: "test-password",
      APP_URL: "http://localhost:3000",
      NODE_ENV: "test",
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
