import typescript from "@rollup/plugin-typescript";
import { dts } from "rollup-plugin-dts";

// One build per entry (NPM_PACKAGE §21): no chunk is shared between entries, so `/errors`,
// `/pkce` and `/version` never pull in the client or Zod.
const ENTRIES = ["index", "errors", "pkce", "version"];

// Peers stay the consumer's; the package's own entry names would be imported, never inlined.
const external = (id) =>
  id === "zod" ||
  id.startsWith("zod/") ||
  id.startsWith("node:") ||
  id.startsWith("@handijitcom/api-client");

// TypeScript alone downlevels to the tsconfig target; no Babel anywhere.
const ts = () => typescript({ tsconfig: "./tsconfig.json" });

export default ENTRIES.flatMap((name) => {
  const input = `./lib/${name}.ts`;
  return [
    {
      input,
      external,
      output: [
        { file: `./build/${name}.mjs`, format: "es", sourcemap: true },
        {
          file: `./build/${name}.cjs`,
          format: "cjs",
          exports: "named",
          sourcemap: true,
        },
      ],
      plugins: [ts()],
    },
    {
      // One bundled declaration per entry, written twice: TypeScript reads the format of a
      // declaration file from its extension, so the ESM entry needs a .d.mts next to the .d.ts.
      input,
      external,
      output: [
        { file: `./build/${name}.d.ts`, format: "es" },
        { file: `./build/${name}.d.mts`, format: "es" },
      ],
      plugins: [dts({ tsconfig: "./tsconfig.json" })],
    },
  ];
});
