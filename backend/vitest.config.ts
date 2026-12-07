import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Generated Prisma Client and the bootstrap file are not unit-tested.
      exclude: ['src/**/*.spec.ts', 'src/generated/**', 'src/main.ts'],
      // claude.md: coverage stays at 80% or above; the run fails below that.
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
