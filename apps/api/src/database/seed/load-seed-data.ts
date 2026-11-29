import { seedData as ci } from './data/ci';
import { seedData as development } from './data/development';
import { seedData as production } from './data/production';
import type { ISeedData, TSeedProfile } from './types';

const SEED_DATA: Readonly<Record<TSeedProfile, ISeedData>> = {
  production,
  development,
  ci,
};

/**
 * Seed data of one profile (`./data/<profile>/index.ts`, owned by the DBA). Static imports on purpose:
 * a dynamic `import('./data/<profile>/index')` fails in the compiled CJS build (ESM resolution needs
 * the `.js` extension and has no directory index), which broke the migrator Job at runtime.
 */
export async function loadSeedData(profile: TSeedProfile): Promise<ISeedData> {
  return SEED_DATA[profile];
}
