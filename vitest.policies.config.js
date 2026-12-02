import { defineConfig, loadEnv } from 'vite';

// The policy tests (issue B3) run against the real Supabase project, signed in as each test account,
// so they are not part of `npm test` or `npm run check`, which stay offline. `npm run
// test:policies` runs them. The local .env is loaded into the test process only, and nothing prints
// a value from it.
export default defineConfig(({ mode }) => ({
  test: {
    environment: 'node',
    include: ['tests/policies/**/*.policies.js'],
    env: loadEnv(mode, process.cwd(), ''),
    testTimeout: 20000,
    hookTimeout: 30000,
    fileParallelism: false,
  },
}));
