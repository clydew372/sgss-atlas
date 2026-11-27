import eslint from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  // tools/overworld-map/.venv is the builder's uv environment; basedpyright ships bundled JavaScript there.
  { ignores: ["dist/**", "node_modules/**", "target/**", "**/*.d.ts", "tools/overworld-map/.venv/**", "vendor/**"] },
  eslint.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // The gate is zero-tolerance; every suppression needs an inline reason
      // recorded in docs/lint-policy.md, so ban the blanket form outright.
      "@typescript-eslint/ban-ts-comment": [
        "error",
        {
          "ts-expect-error": "allow-with-description",
          "ts-ignore": true,
          minimumDescriptionLength: 20,
        },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      "@typescript-eslint/explicit-module-boundary-types": "error",
      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-console": "error",
      "no-restricted-syntax": [
        "error",
        {
          selector: "TSAsExpression > TSAnyKeyword",
          message: "Do not cast to any; narrow the type or validate the value instead.",
        },
        {
          selector: "TSTypeAssertion",
          message: "Do not use angle-bracket type assertions.",
        },
      ],
    },
  },
  {
    files: ["scripts/**/*.ts", "vite.config.ts"],
    rules: {
      // CLI tooling legitimately reports on the standard streams.
      "no-console": "off",
    },
  },
);
