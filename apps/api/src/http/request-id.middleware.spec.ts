import { resolveRequestId } from './request-id.middleware';

describe('resolveRequestId', () => {
  it('reuses a valid incoming id', () => {
    expect(resolveRequestId('abc-123_X.y')).toBe('abc-123_X.y');
  });

  it.each([
    undefined,
    '',
    'has space',
    'x'.repeat(65),
    'line\nbreak',
    ['a'],
  ])('replaces an invalid id (%j) with a UUID', (incoming) => {
    expect(resolveRequestId(incoming)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});
