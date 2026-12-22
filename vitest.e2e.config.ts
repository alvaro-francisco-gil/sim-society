import { defineConfig } from "vitest/config";
// End-to-end: needs the Minecraft server up (pnpm mc:up). Not run in CI.
export default defineConfig({ test: { globalSetup: "tests/temp-dir.ts", include: ["tests/**/*.e2e.test.ts"], fileParallelism: false, testTimeout: 180_000, hookTimeout: 120_000 } });
