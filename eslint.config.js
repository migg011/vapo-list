import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/no-explicit-any": "error",
      "no-debugger": "error",
    },
  },
  {
    files: ["src/components/**/*.tsx"],
    ignores: ["src/components/ShoppingApp/ShoppingApp.tsx"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: [
          {
            name: "@/lib/firebase",
            message: "UI components must not import Firebase directly. Use hooks layer.",
          },
          {
            name: "@/lib/firebaseUtils",
            message: "UI components must not import Firebase utils directly. Use hooks layer.",
          },
          {
            name: "firebase/firestore",
            message: "UI components must not import Firestore directly. Use hooks layer.",
          },
          {
            name: "firebase/auth",
            message: "UI components must not import Firebase Auth directly. Use hooks layer.",
          },
        ],
      }],
    },
  },
  {
    files: ["src/components/ShoppingApp/ShoppingApp.tsx"],
    rules: {
      "no-restricted-imports": ["warn", {
        paths: [
          {
            name: "@/lib/firebase",
            message: "TODO: Move Firestore writes to hooks layer. ShoppingApp.tsx has handleBulkImportItem with direct Firestore calls.",
          },
          {
            name: "@/lib/firebaseUtils",
            message: "TODO: Move touchRoom calls to hooks layer.",
          },
          {
            name: "firebase/firestore",
            message: "TODO: Move Firestore operations to hooks layer.",
          },
        ],
      }],
    },
  },
  {
    files: ["src/test/**", "src/**/*.test.*", "src/**/__tests__/**"],
    rules: {
      "no-restricted-imports": "off",
      "no-console": "off",
    },
  },
);
