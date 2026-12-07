export interface Group {
  /** Shown on the banner once the group is found. */
  title: string;
  words: readonly [string, string, string, string];
  /** Neon colour used for the banner and the found-group burst. */
  color: number;
}

export interface Puzzle {
  name: string;
  groups: readonly [Group, Group, Group, Group];
}

export const GROUP_COLORS = [0x22d3ee, 0xf472b6, 0xa3e635, 0xfb923c] as const;

/**
 * Each puzzle has 16 unique words. Some words look like they belong to two
 * groups (PUSH, SELECT, DECIMAL…), but only one way of splitting them works.
 */
export const PUZZLES: readonly Puzzle[] = [
  {
    name: 'Puzzle 1',
    groups: [
      { title: 'Git commands', words: ['COMMIT', 'MERGE', 'CLONE', 'REBASE'], color: GROUP_COLORS[0] },
      { title: 'HTTP methods', words: ['GET', 'POST', 'PATCH', 'DELETE'], color: GROUP_COLORS[1] },
      { title: 'JavaScript array methods', words: ['PUSH', 'MAP', 'FILTER', 'SLICE'], color: GROUP_COLORS[2] },
      { title: 'Primitive types', words: ['STRING', 'BOOLEAN', 'NUMBER', 'NULL'], color: GROUP_COLORS[3] },
    ],
  },
  {
    name: 'Puzzle 2',
    groups: [
      { title: 'Control-flow keywords', words: ['IF', 'ELSE', 'WHILE', 'BREAK'], color: GROUP_COLORS[0] },
      { title: 'Data structures', words: ['STACK', 'QUEUE', 'TREE', 'GRAPH'], color: GROUP_COLORS[1] },
      { title: 'CSS box model', words: ['MARGIN', 'BORDER', 'PADDING', 'CONTENT'], color: GROUP_COLORS[2] },
      { title: 'Programming languages', words: ['RUBY', 'RUST', 'SWIFT', 'GO'], color: GROUP_COLORS[3] },
    ],
  },
  {
    name: 'Puzzle 3',
    groups: [
      { title: 'HTML tags', words: ['DIV', 'SPAN', 'FORM', 'TABLE'], color: GROUP_COLORS[0] },
      { title: 'SQL keywords', words: ['SELECT', 'JOIN', 'WHERE', 'FROM'], color: GROUP_COLORS[1] },
      { title: 'Bitwise operators', words: ['AND', 'OR', 'XOR', 'NOT'], color: GROUP_COLORS[2] },
      { title: 'Number bases', words: ['BINARY', 'OCTAL', 'HEX', 'DECIMAL'], color: GROUP_COLORS[3] },
    ],
  },
];
