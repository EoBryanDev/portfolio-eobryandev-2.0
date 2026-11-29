import { TechCategory, TechSkill } from './tech-category.entity';
import { toTechStackV1 } from './tech-stack.mapper';

describe('toTechStackV1', () => {
  it('maps only contract fields and keeps empty skills', () => {
    const category = Object.assign(
      new TechCategory('fullstack', 'Fullstack', 'desc', 'LAYERS', 1, [
        Object.assign(new TechSkill('Node.js', 'ADVANCED', 1), { extra: 'x' }),
      ]),
      { leaked: 'secret' },
    );
    const empty = new TechCategory('devops', 'DevOps', 'd', 'TERMINAL', 2, []);

    expect(toTechStackV1([category, empty])).toEqual({
      categories: [
        {
          id: 'fullstack',
          title: 'Fullstack',
          description: 'desc',
          iconKey: 'LAYERS',
          order: 1,
          skills: [{ name: 'Node.js', level: 'ADVANCED', order: 1 }],
        },
        {
          id: 'devops',
          title: 'DevOps',
          description: 'd',
          iconKey: 'TERMINAL',
          order: 2,
          skills: [],
        },
      ],
    });
  });

  it('returns an empty list for no categories', () => {
    expect(toTechStackV1([])).toEqual({ categories: [] });
  });
});
