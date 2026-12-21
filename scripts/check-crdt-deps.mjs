// Fails when packages/crdt declares any runtime dependency. The CRDT must stay dependency-free.
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../packages/crdt/package.json', import.meta.url), 'utf8'));
const deps = { ...pkg.dependencies, ...pkg.peerDependencies, ...pkg.optionalDependencies };
const names = Object.keys(deps);
if (names.length > 0) {
  console.error(`packages/crdt must have zero runtime dependencies, found: ${names.join(', ')}`);
  process.exit(1);
}
console.log('packages/crdt: zero runtime dependencies');
