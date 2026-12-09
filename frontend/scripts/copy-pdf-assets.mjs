import { cp, mkdir } from "node:fs/promises";

const path = name => new URL(`../${name}`, import.meta.url);
await mkdir(path("public/vendor/"), { recursive: true });
for (const name of ["cmaps", "iccs", "standard_fonts", "wasm"]) {
  await cp(path(`node_modules/pdfjs-dist/${name}/`), path(`public/vendor/${name}/`), { recursive: true });
}
await cp(path("node_modules/pdfjs-dist/LICENSE"), path("public/vendor/LICENSE"));
