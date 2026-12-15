import { existsSync, readFileSync } from "node:fs";
import { brotliCompressSync, gzipSync } from "node:zlib";

// The ESM file is what a bundler starts from; its gzip size is each entry's budget (§21).
// Zod is not in these numbers: it is the consumer's peer.
// index: 10 500 → 11 000 in 1.1.0 for custom headers (validation, case-insensitive merge,
// reserved credentials headers): +0.84 kB gzip of unminified, commented output.
// pkce: 2 400 → 3 100 in 1.2.0 for the injected cryptography of React Native (option checks,
// fail-closed byte counts): +0.73 kB gzip of unminified, commented output.
const GZIP_BUDGET_BYTES = {
  index: 11_000,
  errors: 3_400,
  pkce: 3_100,
  version: 2_600,
};

const ENTRIES = Object.keys(GZIP_BUDGET_BYTES);
const OUTPUTS = ENTRIES.flatMap((name) => [
  `build/${name}.mjs`,
  `build/${name}.cjs`,
  `build/${name}.d.ts`,
]);

const missing = OUTPUTS.filter((file) => !existsSync(file));
if (missing.length > 0) {
  console.error(
    `report-size: missing ${missing.join(", ")}; run "npm run build" first`
  );
  process.exit(1);
}

const formatBytes = (bytes) => `${(bytes / 1000).toFixed(2)} kB`;

const rows = OUTPUTS.map((file) => {
  const content = readFileSync(file);
  return {
    file,
    raw: content.length,
    gzip: gzipSync(content, { level: 9 }).length,
    brotli: brotliCompressSync(content).length,
  };
});

console.log("| File | Raw | Gzip | Brotli |");
console.log("| --- | --- | --- | --- |");
for (const { file, raw, gzip, brotli } of rows) {
  console.log(
    `| \`${file}\` | ${formatBytes(raw)} | ${formatBytes(gzip)} | ${formatBytes(brotli)} |`
  );
}

console.log("");
let isOverBudget = false;
for (const name of ENTRIES) {
  const file = `build/${name}.mjs`;
  const { gzip } = rows.find((row) => row.file === file);
  const budget = GZIP_BUDGET_BYTES[name];
  const verdict = gzip <= budget ? "within" : "OVER";
  if (gzip > budget) isOverBudget = true;
  console.log(`${file}: ${gzip} B gzip, ${verdict} the ${budget} B budget`);
}

if (isOverBudget) process.exit(1);
