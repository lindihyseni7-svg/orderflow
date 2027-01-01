import type { NextConfig } from "next";

const config: NextConfig = {
  // Vercel packs the app in its own way.
  ...(!process.env.VERCEL && { output: "standalone" as const }), poweredByHeader: false, serverExternalPackages: ["postgres", "nodemailer"],
  // Files that are opened by their name while the server runs. The build can't see that it needs them.
  outputFileTracingIncludes: { "/**": ["./server/migrations/*"] },
  headers: async () => [{ source: "/((?!api/).*)", headers: [
    { key: "x-content-type-options", value: "nosniff" }, { key: "referrer-policy", value: "same-origin" }, { key: "x-frame-options", value: "DENY" }, { key: "permissions-policy", value: "camera=(self), microphone=(), geolocation=()" },
    { key: "content-security-policy", value: `default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'` },
  ] }],
};
export default config;
