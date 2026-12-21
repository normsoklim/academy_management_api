import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  // libphonenumber-js bundles metadata as JSON and has CJS/ESM interop issues
  // under Vitest's ESM loader. Disable dep optimization for it so it loads as-is.
  optimizeDeps: {
    disabled: ['libphonenumber-js', 'libphonenumber-js/max'],
  },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
  },
});
