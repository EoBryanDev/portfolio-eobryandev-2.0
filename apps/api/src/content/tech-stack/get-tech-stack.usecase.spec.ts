import { GetTechStackUseCase } from './get-tech-stack.usecase';
import { TechCategory, TechSkill } from './tech-category.entity';

describe('GetTechStackUseCase', () => {
  it('maps the repository result to the v1 DTO', async () => {
    const useCase = new GetTechStackUseCase({
      findAllWithSkills: async () => [
        new TechCategory('a', 'A', 'd', 'LAYERS', 1, [
          new TechSkill('s', 'BASIC', 1),
        ]),
      ],
    });

    await expect(useCase.execute('1')).resolves.toEqual({
      categories: [
        {
          id: 'a',
          title: 'A',
          description: 'd',
          iconKey: 'LAYERS',
          order: 1,
          skills: [{ name: 's', level: 'BASIC', order: 1 }],
        },
      ],
    });
  });

  it('propagates repository errors', async () => {
    const useCase = new GetTechStackUseCase({
      findAllWithSkills: async () => {
        throw new Error('boom');
      },
    });
    await expect(useCase.execute('1')).rejects.toThrow('boom');
  });
});
