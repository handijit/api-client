import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

// What each entry's built code may import (NPM_PACKAGE §21): only the main entry needs its
// peer; the other three load in a renderer or a preload script without Zod.
const ALLOWED_IMPORTS = {
  index: ["zod"],
  errors: [],
  pkce: [],
  version: [],
};

const ESM_IMPORT_PATTERN =
  /(?:^|[\s;])(?:import|export)\s[^"'`]*?from\s*["']([^"']+)["']|(?:^|[\s;])import\s*["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;
const CJS_REQUIRE_PATTERN = /\brequire\(\s*["']([^"']+)["']\s*\)/g;

const failures = [];
const fail = (message) => failures.push(message);

const specifiersOf = (file, pattern) =>
  [...readFileSync(file, "utf8").matchAll(pattern)].map(
    (match) => match[1] ?? match[2] ?? match[3]
  );

const pkg = JSON.parse(readFileSync("package.json", "utf8"));

// Every path package.json promises must exist.
const promisedPaths = new Set([pkg.main, pkg.module, pkg.types]);
const collect = (value) => {
  if (typeof value === "string") promisedPaths.add(value);
  else if (Array.isArray(value)) value.forEach(collect);
  else if (value !== null && typeof value === "object")
    Object.values(value).forEach(collect);
};
collect(pkg.exports);
collect(pkg.typesVersions);
for (const path of promisedPaths) {
  if (!existsSync(path))
    fail(`package.json promises ${path}, which is missing`);
}

const require = createRequire(import.meta.url);

for (const [entry, allowed] of Object.entries(ALLOWED_IMPORTS)) {
  const esmFile = `build/${entry}.mjs`;
  const cjsFile = `build/${entry}.cjs`;
  const files = [
    [esmFile, ESM_IMPORT_PATTERN],
    [cjsFile, CJS_REQUIRE_PATTERN],
    [`build/${entry}.d.ts`, ESM_IMPORT_PATTERN],
    [`build/${entry}.d.mts`, ESM_IMPORT_PATTERN],
  ];
  for (const [file, pattern] of files) {
    for (const specifier of specifiersOf(file, pattern)) {
      if (!allowed.includes(specifier)) {
        fail(
          `${file} imports "${specifier}"; allowed: ${allowed.join(", ") || "nothing"}`
        );
      }
    }
  }

  const esmNames = Object.keys(
    await import(pathToFileURL(esmFile).href)
  ).sort();
  const cjsNames = Object.keys(require(`../${cjsFile}`)).sort();
  if (JSON.stringify(esmNames) !== JSON.stringify(cjsNames)) {
    fail(
      `${entry}: ESM exports [${esmNames.join(", ")}] but CJS exports [${cjsNames.join(", ")}]`
    );
  }
  console.log(`${entry}: ${esmNames.length} exports, ESM and CJS agree`);
}

if (failures.length > 0) {
  for (const message of failures) console.error(`verify-build: ${message}`);
  process.exit(1);
}
console.log("verify-build: every entry imports only what its process can load");
