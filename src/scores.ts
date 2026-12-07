/**
 * Shared high scores.
 *
 * Published as a Claude artifact, scores live in the artifact's shared
 * database (the `db` capability), so every player sees the same table.
 * Each player has one document, `scores/<their id>`, holding their name and
 * their best result for each puzzle. Everyone can read the table; each player
 * can only write their own document; the owner can tidy any of them.
 *
 * Running locally with `npm run dev` there is no Claude database, so scores
 * are kept in this browser only and the table says so.
 */

export interface RunResult {
  time: number; // seconds
  mistakes: number;
}

export interface ScoreRow {
  id: string;
  name: string;
  score: number;
  time: number;
  mistakes: number;
  isMe: boolean;
}

export type BoardState = 'connecting' | 'live' | 'local' | 'unavailable' | 'slow';

export interface SubmitOutcome {
  ok: boolean;
  improved: boolean;
  best?: number;
  message: string;
}

/** Ranking: total seconds, plus a 10-second penalty for each mistake. Lower is better. */
export const MISTAKE_PENALTY = 10;
export const scoreFor = (r: RunResult) => Math.round(r.time) + r.mistakes * MISTAKE_PENALTY;

const TOP_N = 10;
const NAME_MAX = 20;

export function cleanName(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX);
}

// Field names per puzzle: top-level so the database can sort on them.
const f = (puzzle: number) => ({
  score: `score_${puzzle}`,
  time: `time_${puzzle}`,
  mistakes: `mistakes_${puzzle}`,
  at: `at_${puzzle}`,
});

// ---- Minimal types for the parts of the Claude runtime this file uses ----
interface Snap {
  id: string;
  exists: boolean;
  data(): Record<string, unknown> | undefined;
}
interface QuerySnap {
  docs: Snap[];
  metadata: { fromCache: boolean };
}
interface DocRef {
  get(): Promise<Snap>;
  set(data: Record<string, unknown>): Promise<void>;
}
interface Query {
  orderBy(field: string, dir?: 'asc' | 'desc'): Query;
  limit(n: number): Query;
  onSnapshot(next: (s: QuerySnap) => void, error?: (e: { code: string }) => void): () => void;
}
interface Db {
  doc(path: string): DocRef;
  collection(path: string): Query;
}
interface UserCap {
  id(): Promise<string | null>;
}
declare global {
  interface Window {
    claude?: { use(name: string): Promise<unknown> };
  }
}

type Listener = (rows: ScoreRow[], state: BoardState) => void;

export class ScoreBoard {
  state: BoardState = 'connecting';
  private db: Db | null = null;
  private myId: string | null = null;
  private puzzle = -1;
  private unsubscribe: (() => void) | null = null;
  private rows: ScoreRow[] = [];
  private readonly listeners = new Set<Listener>();
  private loadTimer = 0;
  private readonly local = new LocalScores();

  async connect() {
    if (!window.claude) {
      this.state = import.meta.env.DEV ? 'local' : 'unavailable';
      this.resubscribe();
      return;
    }
    try {
      const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      this.db = (db as Db | null) ?? null;
      this.myId = user ? await (user as UserCap).id() : null;
    } catch {
      this.db = null;
    }
    this.state = this.db ? 'connecting' : 'unavailable';
    this.resubscribe();
  }

  /** Lowest score first, only players who have finished this puzzle. */
  watch(puzzle: number, listener: Listener) {
    this.listeners.add(listener);
    if (puzzle !== this.puzzle) {
      this.puzzle = puzzle;
      this.rows = [];
      this.resubscribe();
    } else {
      listener(this.rows, this.state);
    }
    return () => this.listeners.delete(listener);
  }

  get canSave() {
    return this.state === 'local' || (!!this.db && !!this.myId && this.state !== 'unavailable');
  }

  async submit(puzzle: number, rawName: string, run: RunResult): Promise<SubmitOutcome> {
    const name = cleanName(rawName);
    if (!name) return { ok: false, improved: false, message: 'Type a name first.' };
    const score = scoreFor(run);

    if (this.state === 'local') {
      const outcome = this.local.submit(puzzle, name, run, score);
      this.emitLocal();
      return outcome;
    }
    if (!this.db || !this.myId) {
      return { ok: false, improved: false, message: 'Sign in to Claude to save your score.' };
    }

    const keys = f(puzzle);
    const ref = this.db.doc(`scores/${this.myId}`);
    try {
      const snap = await ref.get();
      const current = (snap.exists ? snap.data() : undefined) ?? {};
      const previous = typeof current[keys.score] === 'number' ? (current[keys.score] as number) : Infinity;
      const improved = score < previous;
      const next: Record<string, unknown> = { ...current, name };
      if (improved) {
        Object.assign(next, {
          [keys.score]: score,
          [keys.time]: Math.round(run.time),
          [keys.mistakes]: run.mistakes,
          [keys.at]: Date.now(),
        });
      }
      await ref.set(next);
      return improved
        ? { ok: true, improved, best: score, message: 'Score saved to the shared table!' }
        : { ok: true, improved, best: previous, message: `Name saved. Your best is still ${previous}.` };
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'invalid_argument') {
        return { ok: false, improved: false, message: 'You can see the scores, but your access level can’t save them. Ask the owner for Contributor access.' };
      }
      if (code === 'quota_exceeded') {
        return { ok: false, improved: false, message: 'The score table is full. Ask the owner to clear old entries.' };
      }
      return { ok: false, improved: false, message: 'Couldn’t save right now. Try again in a moment.' };
    }
  }

  private resubscribe() {
    this.unsubscribe?.();
    this.unsubscribe = null;
    window.clearTimeout(this.loadTimer);
    if (this.puzzle < 0) return;

    if (this.state === 'local') return this.emitLocal();
    if (!this.db) return this.emit([], this.state);

    const keys = f(this.puzzle);
    this.state = 'connecting';
    this.emit(this.rows, this.state);
    // If the store hasn't answered in 10 s, say so (but keep listening).
    this.loadTimer = window.setTimeout(() => {
      if (this.state === 'connecting') this.emit(this.rows, (this.state = 'slow'));
    }, 10_000);

    this.unsubscribe = this.db
      .collection('scores')
      .orderBy(keys.score, 'asc')
      .limit(100)
      .onSnapshot(
        (snap) => {
          const rows = snap.docs.map((d) => toRow(d.id, d.data() ?? {}, this.puzzle, this.myId)).filter((r): r is ScoreRow => !!r);
          if (!snap.metadata.fromCache) {
            window.clearTimeout(this.loadTimer);
            this.state = 'live';
          }
          this.emit(rows.slice(0, TOP_N), this.state);
        },
        () => {
          window.clearTimeout(this.loadTimer);
          this.emit(this.rows, (this.state = 'unavailable'));
        },
      );
  }

  private emitLocal() {
    this.emit(this.local.top(this.puzzle, TOP_N), 'local');
  }

  private emit(rows: ScoreRow[], state: BoardState) {
    this.rows = rows;
    this.listeners.forEach((l) => l(rows, state));
  }
}

function toRow(id: string, data: Record<string, unknown>, puzzle: number, myId: string | null): ScoreRow | null {
  const keys = f(puzzle);
  const score = data[keys.score];
  if (typeof score !== 'number') return null; // hasn't finished this puzzle
  return {
    id,
    name: cleanName(String(data.name ?? '')) || 'Anonymous',
    score,
    time: Number(data[keys.time]) || 0,
    mistakes: Number(data[keys.mistakes]) || 0,
    isMe: id === myId,
  };
}

/** Browser-only stand-in used by `npm run dev`. */
class LocalScores {
  private readonly key = 'hello-world-local-scores';

  private load(): Record<string, Record<string, unknown>> {
    try {
      return JSON.parse(localStorage.getItem(this.key) ?? '{}');
    } catch {
      return {};
    }
  }

  top(puzzle: number, n: number): ScoreRow[] {
    const all = this.load();
    return Object.entries(all)
      .map(([id, data]) => toRow(id, data, puzzle, 'me'))
      .filter((r): r is ScoreRow => !!r)
      .sort((a, b) => a.score - b.score)
      .slice(0, n);
  }

  submit(puzzle: number, name: string, run: RunResult, score: number): SubmitOutcome {
    const all = this.load();
    const keys = f(puzzle);
    const me = all.me ?? {};
    const previous = typeof me[keys.score] === 'number' ? (me[keys.score] as number) : Infinity;
    const improved = score < previous;
    me.name = name;
    if (improved) Object.assign(me, { [keys.score]: score, [keys.time]: Math.round(run.time), [keys.mistakes]: run.mistakes });
    all.me = me;
    try {
      localStorage.setItem(this.key, JSON.stringify(all));
    } catch {
      /* private mode: the table just won't remember */
    }
    return improved
      ? { ok: true, improved, best: score, message: 'Saved (test mode: this browser only).' }
      : { ok: true, improved, best: previous, message: `Your best is still ${previous}.` };
  }
}
