import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

// eslint-plugin-react-hooks 7 runs the React Compiler for every rule in its recommended
// set except the two classic ones. On a 500 KB component the compiler needs more than
// Node's default heap (HotelDetail.jsx: out of memory at 2 GB, 99 s at 6 GB), which is
// what crashed `npm run lint`. These files keep the classic hook rules and every other
// rule; only the compiler-backed ones are switched off. Shrink a file below ~300 KB and
// it can come off this list.
const COMPILER_TOO_LARGE = ['src/pages/HotelDetail/HotelDetail.jsx']

const CLASSIC_HOOK_RULES = ['react-hooks/rules-of-hooks', 'react-hooks/exhaustive-deps']
const compilerRulesOff = Object.fromEntries(
  Object.keys(reactHooks.configs.flat.recommended.rules)
    .filter((rule) => !CLASSIC_HOOK_RULES.includes(rule))
    .map((rule) => [rule, 'off']),
)

export default defineConfig([
  globalIgnores([
    'dist',
    'dist-ssr',
    'coverage',
    // Agent worktrees are full checkouts of this repo (each with its own copy of every
    // page); linting the main checkout must not walk into them.
    '.claude',
  ]),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
  {
    files: COMPILER_TOO_LARGE,
    rules: compilerRulesOff,
  },
  {
    // The production static/OG server runs in Node, not the browser.
    files: ['server/**/*.js'],
    languageOptions: { globals: globals.node },
  },
  {
    // Tests run in Node under Vitest with `globals: true` (vite.config.js), so describe/it/
    // expect and Node's global/process exist there without an import.
    files: ['**/*.test.{js,jsx,mjs}', 'src/test/**/*.{js,jsx}'],
    languageOptions: { globals: { ...globals.node, ...globals.vitest } },
  },
])
