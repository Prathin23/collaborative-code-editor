import { build } from "esbuild";
import fs from "node:fs";
const opts = {
  bundle: true,
  minify: true,
  target: "es2022",
  loader: { ".ttf": "file" },
};
await build({ ...opts, entryPoints: ["app.tsx"], outfile: "dist/app.js" });
await build({
  ...opts,
  entryPoints: ["monaco-editor/esm/vs/editor/editor.worker.js"],
  outfile: "dist/worker.js",
});
