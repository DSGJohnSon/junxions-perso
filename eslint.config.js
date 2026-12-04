// @ts-check
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Determinism rules for packages/core (CAHIER_DES_CHARGES.md §10.4).
 * Only + - * /, Math.sqrt, Math.abs/min/max/floor/round/imul/sign/trunc/fround
 * and bit operations are bit-identical across JavaScript engines. Transcendental
 * functions, clocks and randomness are forbidden in core.
 */
const FORBIDDEN_MATH = [
  'random',
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'atan2',
  'sinh',
  'cosh',
  'tanh',
  'asinh',
  'acosh',
  'atanh',
  'exp',
  'expm1',
  'log',
  'log2',
  'log10',
  'log1p',
  'pow',
  'cbrt',
  'hypot',
];

const determinismRules = {
  'no-restricted-properties': [
    'error',
    ...FORBIDDEN_MATH.map((property) => ({
      object: 'Math',
      property,
      message: `Math.${property} is not deterministic across engines (§10.4). Use + - * / and Math.sqrt.`,
    })),
    {
      object: 'performance',
      property: 'now',
      message: 'Clocks are forbidden in core (§10.4).',
    },
    {
      object: 'crypto',
      property: 'getRandomValues',
      message: 'Use the seeded Sfc32 generator (§10.4).',
    },
  ],
  'no-restricted-globals': [
    'error',
    { name: 'Date', message: 'Dates and clocks are forbidden in core (§10.4). Pass time in.' },
    { name: 'performance', message: 'Clocks are forbidden in core (§10.4).' },
    { name: 'crypto', message: 'Use the seeded Sfc32 generator (§10.4).' },
    { name: 'window', message: 'core has no DOM.' },
    { name: 'document', message: 'core has no DOM.' },
  ],
  'no-restricted-syntax': [
    'error',
    {
      selector: "BinaryExpression[operator='**']",
      message:
        'The ** operator may use pow() and is not deterministic (§10.4). Multiply explicitly.',
    },
    {
      selector: "AssignmentExpression[operator='**=']",
      message:
        'The **= operator may use pow() and is not deterministic (§10.4). Multiply explicitly.',
    },
  ],
};

export default tseslint.config(
  {
    ignores: ['**/node_modules/**', '**/dist/**', '**/coverage/**', 'docs/**', '.claude/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['*.{js,ts}', '**/vite.config.ts', '**/vitest.config.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['packages/core/src/**/*.ts'],
    rules: determinismRules,
  },
);
