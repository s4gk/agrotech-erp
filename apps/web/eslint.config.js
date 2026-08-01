// Flat config (ESLint v9). Reescrito para usar SOLO paquetes ya instalados en el
// workspace (@eslint/js + @typescript-eslint/*). El config anterior importaba
// `globals`, `typescript-eslint`, `eslint-plugin-react-hooks` y
// `eslint-plugin-react-refresh`, que nunca se declararon como dependencias, así
// que el lint fallaba con ERR_MODULE_NOT_FOUND. Si se quieren las reglas de
// react-hooks/react-refresh, añadir esos plugins a devDependencies e instalarlos.
import js from '@eslint/js';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';

// Stub del plugin react-hooks: registra `exhaustive-deps` como no-op para que los
// comentarios `// eslint-disable-next-line react-hooks/exhaustive-deps` del código
// no provoquen "Definition for rule not found". Si se instala el plugin real,
// reemplazar este stub por `import reactHooks from 'eslint-plugin-react-hooks'`.
const reactHooksStub = {
  rules: { 'exhaustive-deps': { meta: {}, create: () => ({}) }, 'rules-of-hooks': { meta: {}, create: () => ({}) } },
};

export default [
  { ignores: ['dist/**', 'node_modules/**', 'dev-dist/**'] },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsParser,
      sourceType: 'module',
      ecmaVersion: 2022,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { '@typescript-eslint': tsPlugin, 'react-hooks': reactHooksStub },
    rules: {
      ...tsPlugin.configs.recommended.rules,
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'warn',
      'no-undef': 'off', // el navegador y TS aportan los símbolos; evita falsos positivos
      // type/value merging de TS (p.ej. `type Foo` + `function Foo`) es válido;
      // la regla base de JS no lo entiende y daría falsos positivos.
      'no-redeclare': 'off',
    },
  },
];
