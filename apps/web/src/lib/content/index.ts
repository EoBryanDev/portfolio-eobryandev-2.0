import 'server-only';
import {
  type IParseOptions,
  parseCareer,
  parseHero,
  parseProjects,
  parseStoryPassages,
  parseTechStack,
} from '@portfolio/api-types';
import { readContentEnv } from './env';
import type { TContentPath } from './types';

export { loadSection } from './load-section';
export * from './types';

type TParse = (input: unknown, options: IParseOptions) => unknown;

const PARSERS = {
  '/hero': parseHero,
  '/career': (input: unknown) => parseCareer(input),
  '/tech-stack': (input: unknown) => parseTechStack(input),
  '/projects': parseProjects,
  '/story-passages': (input: unknown) => parseStoryPassages(input),
} satisfies Record<TContentPath, TParse>;

/** Parser bound to ASSETS_BASE_URL (Hero and Projects need it). */
export function parserFor<P extends TContentPath>(
  path: P,
): (input: unknown) => ReturnType<(typeof PARSERS)[P]> {
  return (input) => {
    const { assetsBaseUrl } = readContentEnv(path);
    return (PARSERS[path] as TParse)(input, { assetsBaseUrl }) as ReturnType<
      (typeof PARSERS)[P]
    >;
  };
}
