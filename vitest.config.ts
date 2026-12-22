import { defineConfig } from "vitest/config";
export default defineConfig({ test: { globalSetup: "tests/temp-dir.ts", include: ["tests/**/*.test.ts"], exclude: ["tests/**/*.e2e.test.ts"] } });
