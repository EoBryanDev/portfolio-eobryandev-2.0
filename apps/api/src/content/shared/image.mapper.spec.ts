import { toImageV1 } from './image.mapper';

describe('toImageV1', () => {
  it('maps all four parts', () => {
    expect(toImageV1('https://x/y.webp', 'alt', 10, 20)).toEqual({
      url: 'https://x/y.webp',
      alt: 'alt',
      width: 10,
      height: 20,
    });
  });

  it.each([
    [null, 'a', 1, 1],
    ['u', null, 1, 1],
    ['u', 'a', null, 1],
    ['u', 'a', 1, null],
    [null, null, null, null],
  ] as const)('returns null when a part is missing (%#)', (u, a, w, h) => {
    expect(toImageV1(u, a, w, h)).toBeNull();
  });
});
