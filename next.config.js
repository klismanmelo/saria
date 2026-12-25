/** @type {import("next").NextConfig} */
const config = {
  poweredByHeader: false,
  // Lidos por um processo separado, que o rastreamento do build não enxerga.
  outputFileTracingIncludes: {
    "/api/projects/*/documents/**": ["src/services/document-processing/read-pdf.js", "node_modules/unpdf/**", "package.json"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};
export default config;
