import js from "@eslint/js";
import ts from "typescript-eslint";

export default [
  js.configs.recommended,
  ...ts.configs.recommended,
  { files: ["**/*.ts"], rules: { "no-eval": "error", "no-throw-literal": "error" } },
];
