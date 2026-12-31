import { defineConfig } from "vitest/config";

const url = process.env.TEST_DATABASE_URL ?? "postgres://orderflow:orderflow@localhost:5432/orderflow_test";
export default defineConfig({ resolve: { alias: { "@": import.meta.dirname } }, test: { include: ["{core,server}/**/*.test.ts"], env: { DATABASE_URL: url }, testTimeout: 30_000 } });
