import {
  library,
  patterns,
  restrictGlobals,
  restrictImports,
} from "@handijitcom/config/eslint";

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
  ...patterns.node,
  message: "The library runs in the browser too; use web APIs only.",
};

const layerOf = (entry) => {
  const own = ENTRY_FOLDERS[entry];
  const foreign = Object.values(ENTRY_FOLDERS)
    .flat()
    .filter((folder) => !own.includes(folder));
  return {
    name: `api-client/entry/${entry}`,
    files: own.map((folder) => `lib/${folder}/**/*.ts`),
    rules: restrictImports([
      PLATFORM_IMPORTS,
      {
        group: foreign.map((folder) => `../${folder}/*`),
        message:
          "An entry reaches another entry's code through lib/shared or lib/helpers only.",
      },
    ]),
  };
};

export default [
  ...library({ rootDir: import.meta.dirname }),
  {
    name: "api-client/platform",
    files: ["lib/**/*.ts"],
    rules: {
      ...restrictGlobals(
        ["window", "document", "navigator", "process", "Buffer"].map(
          (name) => ({
            name,
            message:
              "The library runs in Node, Electron and the browser alike.",
          })
        )
      ),
      ...restrictImports([PLATFORM_IMPORTS]),
    },
  },
  ...Object.keys(ENTRY_FOLDERS).map(layerOf),
];
