// @ts-check
const eslint = require("@eslint/js");
const tseslint = require("typescript-eslint");
const angular = require("angular-eslint");
const architecture = require("./tools/eslint/architecture-rule.cjs");

// Which folder of src/app may import which: docs/architecture.md, "Folders".
// Lazy imports (`import()`) are not checked by no-restricted-imports.
// A pattern is [regex, message] or [regex, message, importNames] (only those names are forbidden).
const forbidImports = (...patterns) => ({
  "no-restricted-imports": ["error", {
    patterns: patterns.map(([regex, message, importNames]) => (importNames ? { regex, message, importNames } : { regex, message })),
  }],
});
const folders = (names) => `(^|/)(${names})/`;
const OWN_WIDGET_ONLY = "A widget does not import another widget: move the shared part to widget-kit/.";
// Widgets read their data through WidgetDataDirective (exact or wildcard paths). Specs may still
// provide a DataService stand-in.
const NO_DATA_SERVICE = ["(^|/)core/data/data\\.service$", "A widget reads its data through WidgetDataDirective (exact or wildcard paths), not DataService.", ["DataService"]];
const SPECS = ["**/*.spec.ts"];
const CORE_ONLY = [folders("widget-kit|widgets|kip-ui"), "core/ only imports from core/."];
// These services open a part of the KIP interface.
const OPENS_UI = ["ui/dialog", "ui/toast", "notifications/notification-overlay", "dashboard/widget-edit"].map(name => `src/app/core/${name}.service*.ts`);
// The controls of the options dialog list the paths and sources that DataService knows.
const OPTION_CONTROLS = ["src/app/widget-kit/options/**/*.ts"];
// Those that a widget brings are in a folder of the widget named `*-option`.
const OWN_OPTION_CONTROLS = ["src/app/widgets/*/*-option/*.ts"];
// The directive that gives the widgets their data.
const DATA_DIRECTIVE = "src/app/widget-kit/runtime/widget-data.directive.ts";
const KIT_ONLY = [folders("widgets|kip-ui"), "widget-kit/ only imports from core/ and widget-kit/."];
/** The same import rules for a folder's code and specs; the code also may not import DataService. */
const widgetCode = (files, ...patterns) => [
  { files, ignores: [...SPECS, DATA_DIRECTIVE, ...OPTION_CONTROLS, ...OWN_OPTION_CONTROLS], rules: forbidImports(...patterns, NO_DATA_SERVICE) },
  { files: files.map(glob => glob.replace(/\.ts$/, ".spec.ts")), rules: forbidImports(...patterns) },
];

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
    // This folder's tsconfig, so an editor with several KIP checkouts open (git worktrees) does not mix them up.
    languageOptions: { parserOptions: { tsconfigRootDir: __dirname } },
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
  { files: ["src/app/core/**/*.ts"], ignores: OPENS_UI, rules: forbidImports(CORE_ONLY) },
  // The configuration engine, the session, the browser's storage and the requests: each has its owners, listed in
  // tools/eslint/architecture-owners.cjs.
  { files: ["src/app/**/*.ts"], ignores: SPECS, plugins: { kip: { rules: { architecture } } }, rules: { "kip/architecture": "error" } },
  ...widgetCode(["src/app/widget-kit/**/*.ts"], KIT_ONLY),
  { files: [DATA_DIRECTIVE, ...OPTION_CONTROLS], rules: forbidImports(KIT_ONLY) },
  ...widgetCode(["src/app/widgets/*/*.ts"],
    [folders("kip-ui"), "A widget only imports from core/ and widget-kit/."],
    ["^\\.\\./(?!\\.\\./)", OWN_WIDGET_ONLY],
  ),
  ...widgetCode(["src/app/widgets/*/*/*.ts"],
    [folders("kip-ui"), "A widget only imports from core/ and widget-kit/."],
    ["^\\.\\./\\.\\./(?!\\.\\./)", OWN_WIDGET_ONLY],
  ),
  // Loaded at startup, unlike the components: they stay light. Replaces the rule above for these files.
  {
    files: ["src/app/widgets/*/*.definition.ts", "src/app/widgets/*/*.config.ts"],
    rules: forbidImports(
      ["^(?!\\.\\.?/)", "A definition or a config is loaded at startup: it imports no library."],
      ["\\.component$", "A definition or a config is loaded at startup: only `load` imports the component, with import()."],
      [folders("kip-ui"), "A widget only imports from core/ and widget-kit/."],
      ["^\\.\\./(?!\\.\\./)", OWN_WIDGET_ONLY],
    ),
  },
  {
    files: ["src/app/widgets/widget-registry.ts"],
    rules: forbidImports(["^(?!.*(\\.definition|/widget-definition)$)", "The registry only imports widget definitions."]),
  },
  {
    files: ["**/*.html"],
    extends: [
      ...angular.configs.templateRecommended,
      ...angular.configs.templateAccessibility,
    ],
    rules: {},
  },
  // The styles of KIP's interface are in its SCSS files, which Stylelint checks (stylelint.config.mjs). A bound style is a
  // value worked out in the code.
  {
    files: ["src/app/kip-ui/**/*.html", "src/app/widget-kit/options/**/*.html", "src/app/widgets/*/*-option/**/*.html"],
    rules: { "@angular-eslint/template/no-inline-styles": ["error", { allowBindToStyle: true }] },
  }
);
