import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import prettier from "eslint-config-prettier/flat";
import tseslint from "typescript-eslint";

// The folders that belong to one entry (NPM_PACKAGE §21). An entry imports its own folders,
// `shared/`, `helpers/` and `types/`, never another entry's folder.
const ENTRY_FOLDERS = {
  index: ["client", "update-policy"],
  errors: ["errors"],
  pkce: ["pkce"],
  version: ["version"],
};

// The library runs in Node, Electron and the browser: nothing of Node, nothing of the DOM.
const PLATFORM_IMPORTS = {
  group: ["node:*"],
  message: "The library runs in the browser too; use web APIs only.",
};

const layerOf = (entry) => {
  const own = ENTRY_FOLDERS[entry];
  const foreign = Object.values(ENTRY_FOLDERS)
    .flat()
    .filter((folder) => !own.includes(folder));
  return {
    files: own.map((folder) => `lib/${folder}/**/*.ts`),
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            PLATFORM_IMPORTS,
            {
              group: foreign.map((folder) => `../${folder}/*`),
              message:
                "An entry reaches another entry's code through lib/shared or lib/helpers only.",
            },
          ],
        },
      ],
    },
  };
};

export default defineConfig([
  globalIgnores(["build/**", "coverage/**"]),
  {
    files: ["**/*.ts", "**/*.mts"],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "no-console": "error",
    },
  },
  {
    files: ["lib/**/*.ts"],
    rules: {
      // The public contract must not be a side effect of type inference.
      "@typescript-eslint/explicit-module-boundary-types": "error",
      "no-restricted-globals": [
        "error",
        "window",
        "document",
        "navigator",
        "process",
        "Buffer",
      ],
      "no-restricted-imports": ["error", { patterns: [PLATFORM_IMPORTS] }],
    },
  },
  ...Object.keys(ENTRY_FOLDERS).map(layerOf),
  prettier,
]);
