/** The five kinds of video a topic can become. Safe to import in the browser. */
export const APPROACHES = {
  myth: 'Myth-buster',
  why: 'Why you do this',
  mystery: 'Mystery or experiment story',
  idea: 'One big idea, applied',
  list: 'List',
} as const;
export type Approach = keyof typeof APPROACHES;
export const APPROACH_IDS = Object.keys(APPROACHES) as [Approach, ...Approach[]];
