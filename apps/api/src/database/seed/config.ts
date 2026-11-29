import { SEED_PROFILES, type TSeedProfile } from './types';

export const ASSETS_BASE_URL_PATTERN =
  /^https:\/\/objectstorage\.[a-z0-9-]+\.oraclecloud\.com\/n\/[a-z0-9]+\/b\/eobryandev\/o\/portfolio-eobryandev-2\.0\/$/;

/** `SEED_PROFILE` is required, with no default. Error messages never echo the value. */
export function parseSeedProfile(raw: string | undefined): TSeedProfile {
  const profile = SEED_PROFILES.find((candidate) => candidate === raw);
  if (!profile) {
    throw new Error(
      `Invalid environment: SEED_PROFILE is required and must be one of ${SEED_PROFILES.join(', ')}`,
    );
  }
  return profile;
}

export function parseAssetsBaseUrl(raw: string | undefined): string {
  if (raw === undefined || !ASSETS_BASE_URL_PATTERN.test(raw)) {
    throw new Error(
      'Invalid environment: ASSETS_BASE_URL must be the exact bucket prefix of D-221-6 (https://objectstorage.<region>.oraclecloud.com/n/<ns>/b/eobryandev/o/portfolio-eobryandev-2.0/)',
    );
  }
  return raw;
}
