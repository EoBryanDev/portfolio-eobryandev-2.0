// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getFlags, isFlagOn } from './flags';

afterEach(() => vi.unstubAllEnvs());

describe('flags', () => {
  it('defaults to off when variables are missing', () => {
    expect(getFlags()).toEqual({ storySection: false, contentApi: false });
  });

  it.each(['true', 'TRUE', '1', 'on'])('treats %s as on', (v) => {
    expect(isFlagOn(v)).toBe(true);
  });

  it.each([
    undefined,
    '',
    'false',
    '0',
    'yes?',
    'maybe',
  ])('treats %s as off', (v) => {
    expect(isFlagOn(v)).toBe(false);
  });

  it('reads the environment at call time, not import time', () => {
    expect(getFlags().storySection).toBe(false);
    vi.stubEnv('FEATURE_STORY_SECTION', 'true');
    expect(getFlags().storySection).toBe(true);
    expect(getFlags().contentApi).toBe(false);
    vi.stubEnv('FEATURE_CONTENT_API', 'true');
    expect(getFlags().contentApi).toBe(true);
  });
});
