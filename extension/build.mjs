// Builds the Meet extension into extension/dist (load it unpacked from there).
// HOTMIC_API sets the backend; it defaults to the deployed app.
import { build } from "esbuild";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const api = (process.env.HOTMIC_API ?? "https://hot-mic-virid.vercel.app").replace(/\/$/, "");
const out = new URL("./dist/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });

const common = {
  bundle: true,
  minify: true,
  target: "chrome120",
  loader: { ".css": "text" },
  define: { "process.env.NODE_ENV": '"production"', __HOTMIC_API__: JSON.stringify(api) },
  jsx: "automatic",
  logLevel: "warning",
};
await build({ ...common, entryPoints: ["extension/src/main-world.ts"], outfile: `${out}main-world.js` });
await build({ ...common, entryPoints: ["extension/src/content.tsx"], outfile: `${out}content.js` });

const manifest = readFileSync(new URL("./manifest.json", import.meta.url), "utf8").replace("__API__", api);
writeFileSync(`${out}manifest.json`, manifest);
cpSync(new URL("./icons/", import.meta.url), out, { recursive: true });
console.log(`extension/dist built for ${api}`);
