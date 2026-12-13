import js from "@eslint/js";
import globals from "globals";
import hooks from "eslint-plugin-react-hooks";
import ts from "typescript-eslint";

export default ts.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "**/e2e-results/**", "**/playwright-report/**"] },
  js.configs.recommended,
  ts.configs.strict,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { "react-hooks": hooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      // The code leans on `!` after checks the compiler cannot follow.
      "@typescript-eslint/no-non-null-assertion": "off",
      // `_name` marks a value taken out of an object on purpose.
      "@typescript-eslint/no-unused-vars": ["error", { varsIgnorePattern: "^_", argsIgnorePattern: "^_", ignoreRestSiblings: true }],
      // Callbacks may return nothing or a result.
      "@typescript-eslint/no-invalid-void-type": "off",
    },
  },
);
