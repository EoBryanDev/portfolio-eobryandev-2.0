// Server-side only. Never import from a client component and never use
// NEXT_PUBLIC_ for these: values must come from the runtime environment.
// Missing or unrecognized values are off.

export type Flags = {
  storySection: boolean;
  contentApi: boolean;
};

export function isFlagOn(value: string | undefined): boolean {
  if (value === undefined) return false;
  return ['true', '1', 'on'].includes(value.trim().toLowerCase());
}

// Bracket access keeps Next from inlining the value at build time.
export function getFlags(): Flags {
  const env = process.env;
  return {
    storySection: isFlagOn(env['FEATURE_STORY_SECTION']),
    contentApi: isFlagOn(env['FEATURE_CONTENT_API']),
  };
}
