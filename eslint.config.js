// @ts-check
const eslint = require("@eslint/js");
const tseslint = require("typescript-eslint");
const angular = require("angular-eslint");

// Which folder of src/app may import which: docs/architecture.md, "Folders".
// Lazy imports (`import()`) are not checked by no-restricted-imports.
const forbidImports = (...patterns) => ({
  "no-restricted-imports": ["error", { patterns: patterns.map(([regex, message]) => ({ regex, message })) }],
});
const folders = (names) => `(^|/)(${names})/`;
const OWN_WIDGET_ONLY = "A widget does not import another widget: move the shared part to widget-kit/.";

module.exports = tseslint.config(
  {
    files: ["**/*.ts"],
    extends: [
      eslint.configs.recommended,
      ...tseslint.configs.recommended,
      ...tseslint.configs.stylistic,
      ...angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      "@typescript-eslint/no-empty-function": ["off"],
      "@angular-eslint/directive-selector": [
        "off",
        {
          type: "attribute",
          prefix: "app",
          style: "camelCase",
        },
      ],
      "@angular-eslint/component-selector": [
        "off",
        {
          type: "element",
          prefix: "app",
          style: "kebab-case",
        },
      ],
      '@typescript-eslint/no-explicit-any': 'error', // Forbid usage of 'any'
      // New in eslint:recommended with ESLint 10. Temporarily disabled to avoid
      // conflicts with the modern-ui branch: re-enable and fix after it is merged.
      "no-useless-assignment": "off",
      "no-unassigned-vars": "off",
    },
  },
  {
    files: ["src/app/core/**/*.ts"],
    // These services open a part of the KIP interface.
    ignores: ["dialog", "toast", "notification-overlay", "widget-edit"].map(name => `src/app/core/services/${name}.service*.ts`),
    rules: forbidImports([folders("widget-kit|widgets|widget-config|kip-ui"), "core/ only imports from core/."]),
  },
  {
    files: ["src/app/widget-kit/**/*.ts"],
    rules: forbidImports([folders("widgets|widget-config|kip-ui"), "widget-kit/ only imports from core/ and widget-kit/."]),
  },
  {
    files: ["src/app/widgets/*/*.ts"],
    rules: forbidImports(
      [folders("widget-config|kip-ui"), "A widget only imports from core/ and widget-kit/."],
      ["^\\.\\./(?!\\.\\./)", OWN_WIDGET_ONLY],
    ),
  },
  {
    files: ["src/app/widgets/*/*/*.ts"],
    rules: forbidImports(
      [folders("widget-config|kip-ui"), "A widget only imports from core/ and widget-kit/."],
      ["^\\.\\./\\.\\./(?!\\.\\./)", OWN_WIDGET_ONLY],
    ),
  },
  {
    files: ["src/app/widget-config/**/*.ts"],
    rules: forbidImports([folders("kip-ui"), "widget-config/ does not import from kip-ui/."]),
  },
  {
    files: ["**/*.html"],
    extends: [
      ...angular.configs.templateRecommended,
      ...angular.configs.templateAccessibility,
    ],
    rules: {},
  }
);
