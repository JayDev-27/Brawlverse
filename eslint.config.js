import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/**', 'public/**', 'server/.wrangler/**', '**/node_modules/**'] },
  js.configs.recommended,
  { files: ['tools/{benchmark,endurance}.cjs'], languageOptions: { globals: { ...globals.browser, __bv: 'readonly' } } },
  { files: ['game/**/*.js', 'src/**/*.js'], languageOptions: { globals: globals.browser } },
  { files: ['tools/**/*.{js,mjs,cjs}', '*.config.js', 'server/test/**/*.js', '**/*.test.js'],
    languageOptions: { globals: globals.node } },
  { files: ['server/src/**/*.js'], languageOptions: { globals: { ...globals.worker, WebSocketPair: "readonly" } } },
];
