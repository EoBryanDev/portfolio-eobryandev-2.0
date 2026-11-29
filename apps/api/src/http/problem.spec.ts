import { buildProblem, toInstance } from './problem';

describe('buildProblem', () => {
  it('builds a mapped problem without the query string', () => {
    const problem = buildProblem(404, '/nope?secret=1', 'rid');

    expect(problem).toEqual({
      type: 'https://eobryandev.synit.top/problems/not-found',
      title: 'Not Found',
      status: 404,
      detail: 'Resource not found.',
      instance: '/nope',
      requestId: 'rid',
    });
  });

  it('maps unmapped statuses to the generic 500', () => {
    const problem = buildProblem(418, '/x', 'rid');

    expect(problem.status).toBe(500);
    expect(problem.type).toMatch(/internal-error$/);
  });

  it('truncates the instance to 256 characters', () => {
    expect(toInstance(`/${'a'.repeat(500)}`)).toHaveLength(256);
  });
});
