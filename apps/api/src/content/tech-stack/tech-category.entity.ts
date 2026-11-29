export type TTechIconKey = 'LAYERS' | 'TERMINAL' | 'USERS';
export type TSkillLevel = 'BASIC' | 'INTERMEDIATE' | 'ADVANCED';

export class TechSkill {
  constructor(
    readonly name: string,
    readonly level: TSkillLevel,
    readonly order: number,
  ) {}
}

export class TechCategory {
  constructor(
    readonly id: string,
    readonly title: string,
    readonly description: string,
    readonly iconKey: TTechIconKey,
    readonly order: number,
    readonly skills: readonly TechSkill[],
  ) {}
}
