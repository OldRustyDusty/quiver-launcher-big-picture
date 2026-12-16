import js from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/target/**",
      "apps/launcher/src-tauri/gen/**",
      "apps/launcher/src-tauri/src/**",
      "packages/i18n/locales/**",
      ".agents/**",
      ".claude/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/no-unused-expressions": "off",
      "no-control-regex": "off",
      "preserve-caught-error": "off",
    },
  },
  {
    files: ["apps/launcher/src/**/*.{ts,tsx}", "packages/ui/src/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
  {
    // All Tauri IPC calls must go through apps/launcher/src/native.ts so the IPC
    // boundary stays centralized and covered by ipc-contract.test.ts.
    // Component CSS imports are also blocked so UI uses Tailwind CSS v4 utilities.
    files: ["apps/launcher/src/**/*.{ts,tsx}"],
    ignores: ["apps/launcher/src/native.ts", "apps/launcher/src/main.tsx", "**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@tauri-apps/api/core",
              importNames: ["invoke"],
              message: "Call Tauri commands through apps/launcher/src/native.ts.",
            },
          ],
          patterns: [
            {
              group: ["*.css", "**/*.css"],
              message:
                "Style UI with Tailwind CSS v4 utilities using @quiverlauncher/ui/theme.css tokens instead of importing component stylesheets (only apps/launcher/src/main.tsx imports global CSS).",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["apps/launcher/src/main.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@tauri-apps/api/core",
              importNames: ["invoke"],
              message: "Call Tauri commands through apps/launcher/src/native.ts.",
            },
          ],
        },
      ],
    },
  },
  {
    // Shared packages are also consumed by quiverlauncher.com and must never depend on app code or component CSS.
    files: ["packages/*/src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/apps/**"],
              message: "Shared packages under packages/ must not import from apps/.",
            },
            {
              group: ["*.css", "**/*.css"],
              message:
                "Style shared UI components with Tailwind CSS v4 utilities using packages/ui/src/theme.css tokens instead of importing component stylesheets.",
            },
          ],
        },
      ],
    },
  },
);
