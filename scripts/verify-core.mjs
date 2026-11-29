// ATLAS HPC: local regression check. No deployment, credentials or live providers.
// Run: node scripts/verify-core.mjs (Node 24, as used by Render).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const suites = ['login-test.mjs', 'nube-test.mjs', 'groq-test.mjs'];
// Do not pass deployment credentials, database settings, or optional real integrations.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  !/^(ATLAS_|SUPABASE_|GROQ_|PGLITE_MODULE$|NODE_OPTIONS$)/i.test(name)));
const failures = [];
for (const suite of suites) {
  console.log('\n=== ' + suite + ' ===');
  const result = spawnSync(process.execPath, [suite], {
    cwd: root, env, stdio: 'inherit', timeout: 120_000
  });
  if (result.error || result.status !== 0) {
    failures.push(suite);
    console.error(result.error?.message ?? ('Exit: ' + (result.status ?? result.signal)));
  }
}
console.log('\n' + (suites.length - failures.length) + '/' + suites.length + ' suites passed.');
if (failures.length) {
  console.error('Failed: ' + failures.join(', '));
  process.exitCode = 1;
}
