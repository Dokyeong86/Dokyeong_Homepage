// Root ESLint flat config shared by all TypeScript workspaces.
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import nextPlugin from "@next/eslint-plugin-next";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/out/**",
      "**/.next/**",
      "**/next-env.d.ts",
      "target/**",
      // wasm-bindgen output (scripts/wasm/build-*.sh, git-ignored).
      "**/generated/**",
      // wrangler dev/test scratch bundles (git-ignored).
      "**/.wrangler/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "no-console": "off",
    },
  },
  {
    // Plain JS/MJS tooling scripts run on Node.
    files: ["**/*.{js,mjs,cjs}"],
    languageOptions: {
      globals: {
        console: "readonly",
        process: "readonly",
        URL: "readonly",
        Buffer: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
      },
    },
  },
  {
    // Design-owned tooling (HP-012). Unused vars are reported as warnings so the Design agent can
    // clean them up without blocking CI; all other rules apply.
    files: ["packages/design-tokens/src/**/*.{js,mjs}"],
    rules: { "@typescript-eslint/no-unused-vars": "warn" },
  },
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    plugins: { "@next/next": nextPlugin },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs["core-web-vitals"].rules,
      // HP-103a: the public site is a static export of independent HTML documents and uses plain
      // <a> on purpose — full-document navigation between the Quest and Instrument worlds (THEMES
      // §4), no RSC prefetch requests, identical behaviour with JavaScript off (SPEC-001 AC-016).
      "@next/next/no-html-link-for-pages": "off",
    },
  },
);
