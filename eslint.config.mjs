import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const config = [...next, ...typescript, { ignores: [".next/**", "node_modules/**", "next-env.d.ts", "test-results/**", "public/pdf.worker.min.mjs"] }, { rules: { /* A login or logout loads everything anew on purpose, so nothing of the person before stays in memory. */ "@next/next/no-location-assign-relative-destination": "off", "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }] } }];
export default config;
