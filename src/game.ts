import type { Group, Puzzle } from './puzzles';

export type SubmitResult =
  | { kind: 'incomplete' }
  | { kind: 'repeat' }
  | { kind: 'wrong' }
  | { kind: 'correct'; group: Group; won: boolean };

export function shuffle<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Pure game state: which words are left, selected and solved. No rendering. */
export class Game {
  readonly puzzle: Puzzle;
  /** Unsolved words in their on-screen order. */
  remaining: string[];
  readonly selected = new Set<string>();
  readonly solved: Group[] = [];
  mistakes = 0;
  private readonly tried = new Set<string>();

  constructor(puzzle: Puzzle) {
    this.puzzle = puzzle;
    this.remaining = shuffle(puzzle.groups.flatMap((g) => g.words));
  }

  get isWon(): boolean {
    return this.solved.length === this.puzzle.groups.length;
  }

  /** Returns true if the selection changed. */
  toggle(word: string): boolean {
    if (!this.remaining.includes(word)) return false;
    if (this.selected.has(word)) {
      this.selected.delete(word);
      return true;
    }
    if (this.selected.size >= 4) return false;
    this.selected.add(word);
    return true;
  }

  clearSelection(): void {
    this.selected.clear();
  }

  shuffleRemaining(): void {
    this.remaining = shuffle(this.remaining);
  }

  submit(): SubmitResult {
    if (this.selected.size !== 4) return { kind: 'incomplete' };
    const key = [...this.selected].sort().join('|');
    if (this.tried.has(key)) return { kind: 'repeat' };
    this.tried.add(key);

    const unsolved = this.puzzle.groups.filter((g) => !this.solved.includes(g));
    const match = unsolved.find((g) => g.words.every((w) => this.selected.has(w)));
    if (match) {
      this.solved.push(match);
      this.remaining = this.remaining.filter((w) => !this.selected.has(w));
      this.selected.clear();
      return { kind: 'correct', group: match, won: this.isWon };
    }

    this.mistakes++;
    return { kind: 'wrong' };
  }
}
