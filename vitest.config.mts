import { library } from "@handijitcom/config/vitest";

// Server paths run in node, browser paths (`*.dom.test.ts`) in jsdom; 100 % coverage. The
// logic-free entry barrels are measured by index.test.ts.
export default library({
  barrels: [
    "lib/index.ts",
    "lib/errors.ts",
    "lib/pkce.ts",
    "lib/version.ts",
    "lib/types/**",
  ],
  setupFiles: ["./vitest.setup.ts"],
});
