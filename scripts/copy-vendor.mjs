import { cpSync, existsSync, mkdirSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "node_modules", "leaflet", "dist");
const dest = path.join(root, "public", "vendor", "leaflet");

if (!existsSync(dist)) {
  console.log("leaflet is not installed yet; skipping vendor copy");
  process.exit(0);
}

mkdirSync(dest, { recursive: true });
cpSync(path.join(dist, "leaflet.js"), path.join(dest, "leaflet.js"));
cpSync(path.join(dist, "leaflet.css"), path.join(dest, "leaflet.css"));
cpSync(path.join(dist, "images"), path.join(dest, "images"), { recursive: true });
console.log("Copied Leaflet into public/vendor/leaflet");
