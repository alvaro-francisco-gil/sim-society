import { defineConfig } from "vitest/config";
// End-to-end: needs the Minecraft server up (pnpm mc:up). Not run in CI.
// A suite's setup starts the server, which waits for the shared PC's RAM as long as it takes: that wait is no failure.
export default defineConfig({ test: { globalSetup: "tests/temp-dir.ts", include: ["tests/**/*.e2e.test.ts"], fileParallelism: false, testTimeout: 180_000, hookTimeout: 4 * 3_600_000 } });
