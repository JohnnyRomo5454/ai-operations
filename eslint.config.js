import hooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

/** Who may use whom. The engine knows nobody; the screens and the server know everybody. */
const only = (folder, allowed) => ({
  files: [`packages/${folder}/src/**/*.ts`],
  rules: {
    'no-restricted-imports': ['error', { patterns: [{ regex: `^(node:|react|@operations/(?!(${allowed.join('|') || 'none'})$))`, message: `packages/${folder} may only use: ${allowed.join(', ') || 'nothing'}.` }] }],
  },
});

export default tseslint.config(
  { ignores: ['**/dist/**', '**/dist-office/**', '**/node_modules/**', 'test-results/**', 'playwright-report/**', '.data/**'] },
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx,js}'],
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      eqeqeq: 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-console': 'error',
      'no-warning-comments': ['error', { terms: ['todo', 'fixme', 'xxx'], location: 'anywhere' }],
      'no-restricted-syntax': ['error',
        { selector: "MemberExpression[object.name=/^(it|test|describe)$/][property.name=/^(skip|only|todo)$/]", message: 'No skipped or lonely tests.' },
        { selector: "AssignmentExpression[left.property.name=/^(innerHTML|outerHTML)$/]", message: 'What a customer writes is never markup.' },
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: 'What a customer writes is never markup.' },
      ],
    },
  },
  { files: ['apps/web/src/**/*.{ts,tsx}'], plugins: { 'react-hooks': hooks }, rules: { ...hooks.configs.recommended.rules } },
  {
    // A promise that nobody waits for makes a test pass without testing.
    files: ['packages/*/{src,test}/**/*.ts', 'apps/server/**/*.ts', 'apps/web/{src,test}/**/*.{ts,tsx}'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: { '@typescript-eslint/no-floating-promises': 'error', '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: false }] },
  },
  { files: ['tools/**', '**/test/**', 'e2e/**', 'apps/server/**'], rules: { 'no-console': 'off' } },
  only('engine', []),
  only('assistant', ['engine']),
  only('sandbox', ['engine']),
);
