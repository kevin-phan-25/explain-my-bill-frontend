import { defineConfig } from "vite";

export default defineConfig({
  build: { outDir: "build" },
  plugins: [{
    name: "production-content-policy",
    apply: "build",
    transformIndexHtml() {
      return [{
        tag: "meta",
        attrs: {
          "http-equiv": "Content-Security-Policy",
          content: "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; connect-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'",
        },
        injectTo: "head-prepend",
      }];
    },
  }],
});
