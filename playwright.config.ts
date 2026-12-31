import { defineConfig } from "@playwright/test";

const url = process.env.BASE_URL ?? "http://localhost:5080";
export default defineConfig({ testDir: "e2e", timeout: 45_000, fullyParallel: true, workers: 3, retries: process.env.CI ? 1 : 0, reporter: "list", use: { baseURL: url, viewport: { width: 1360, height: 860 }, trace: "retain-on-failure" } });
