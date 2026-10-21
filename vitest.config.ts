import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/configuracao.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // As rules do Firestore so rodam no emulator (exige Java). O emulator
    // define FIRESTORE_EMULATOR_HOST: com ele, o teste das rules entra.
    exclude: process.env.FIRESTORE_EMULATOR_HOST
      ? ["node_modules/**"]
      : ["src/**/regrasDaJanela.test.ts", "node_modules/**"],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
