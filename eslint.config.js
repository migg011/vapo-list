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
    files: ["src/componentes/**/*.tsx"],
    ignores: ["src/componentes/AplicacaoDeCompras/AplicacaoDeCompras.tsx"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: [
          {
            name: "@/biblioteca/firebase",
            message: "Componentes de UI não devem importar o Firebase direto. Use a camada de ganchos.",
          },
          {
            name: "@/biblioteca/utilitariosDoFirebase",
            message: "Componentes de UI não devem importar os utilitários do Firebase direto. Use a camada de ganchos.",
          },
          {
            name: "firebase/firestore",
            message: "Componentes de UI não devem importar o Firestore direto. Use a camada de ganchos.",
          },
          {
            name: "firebase/auth",
            message: "Componentes de UI não devem importar o Auth do Firebase direto. Use a camada de ganchos.",
          },
        ],
      }],
    },
  },
  {
    files: ["src/componentes/AplicacaoDeCompras/AplicacaoDeCompras.tsx"],
    rules: {
      "no-restricted-imports": ["warn", {
        paths: [
          {
            name: "@/biblioteca/firebase",
            message: "PENDENTE: mover as escritas no Firestore para a camada de ganchos. ShoppingApp.tsx tem handleBulkImportItem chamando o Firestore direto.",
          },
          {
            name: "@/biblioteca/utilitariosDoFirebase",
            message: "PENDENTE: mover as chamadas de marcarSalaAtiva para a camada de ganchos.",
          },
          {
            name: "firebase/firestore",
            message: "PENDENTE: mover as operações no Firestore para a camada de ganchos.",
          },
          {
            name: "@/servicos/persistencia/firestore",
            message: "PENDENTE: mover as escritas no Firestore para a camada de ganchos. O componente escreve direto no banco pela fronteira de persistência.",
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
