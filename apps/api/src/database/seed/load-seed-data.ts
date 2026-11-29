import type { ISeedData, TSeedProfile } from './types';

/** Loads `./data/<profile>/index.ts`, which must `export const seedData: ISeedData` (owned by the DBA). */
export async function loadSeedData(profile: TSeedProfile): Promise<ISeedData> {
  const module = (await import(`./data/${profile}/index`)) as {
    seedData?: ISeedData;
  };
  if (!module.seedData) {
    throw new Error(`Seed data for profile ${profile} has no seedData export`);
  }
  return module.seedData;
}
