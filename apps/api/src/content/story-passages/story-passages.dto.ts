/** Contract schema `StoryPassage`. */
export interface IStoryPassageV1Dto {
  readonly id: string;
  readonly text: string;
  readonly order: number;
}

/** Contract schema `StoryPassages`. */
export interface IStoryPassagesV1Dto {
  readonly passages: readonly IStoryPassageV1Dto[];
}
