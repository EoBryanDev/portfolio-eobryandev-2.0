const PROBLEM_BASE = 'https://eobryandev.synit.top/problems';
const MAX_INSTANCE_LENGTH = 256;

export const PROBLEM_CONTENT_TYPE = 'application/problem+json; charset=utf-8';

export interface IProblem {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail: string;
  readonly instance: string;
  readonly requestId: string;
  readonly supportedVersions?: readonly string[];
}

interface IProblemDefinition {
  readonly slug: string;
  readonly title: string;
  readonly detail: string;
}

/** Fixed status map (SR-API-5): no response text is ever derived from an error. */
const PROBLEMS: Readonly<Record<number, IProblemDefinition>> = {
  400: {
    slug: 'unsupported-api-version',
    title: 'Unsupported API Version',
    detail: 'The requested API version is not supported.',
  },
  404: {
    slug: 'not-found',
    title: 'Not Found',
    detail: 'Resource not found.',
  },
  405: {
    slug: 'method-not-allowed',
    title: 'Method Not Allowed',
    detail: 'This API is read-only.',
  },
  500: {
    slug: 'internal-error',
    title: 'Internal Server Error',
    detail: 'An unexpected error occurred.',
  },
  503: {
    slug: 'dependency-unavailable',
    title: 'Service Unavailable',
    detail: 'Content is temporarily unavailable.',
  },
};

export function isMappedStatus(status: number): boolean {
  return status in PROBLEMS;
}

/** Request path without query string, truncated to 256 characters. */
export function toInstance(url: string): string {
  const path = url.split('?')[0] ?? '';
  return path.slice(0, MAX_INSTANCE_LENGTH);
}

export function buildProblem(
  status: number,
  url: string,
  requestId: string,
): IProblem {
  const definition = PROBLEMS[isMappedStatus(status) ? status : 500];
  if (!definition) {
    throw new Error('Problem map is missing the 500 entry');
  }
  return {
    type: `${PROBLEM_BASE}/${definition.slug}`,
    title: definition.title,
    status: isMappedStatus(status) ? status : 500,
    detail: definition.detail,
    instance: toInstance(url),
    requestId,
  };
}
