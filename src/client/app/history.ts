/**
 * Undo and redo, as a list of earlier values. A value is whatever the caller
 * hands in; boards hand in their list of items, which is never changed in
 * place, so keeping an old one costs nothing.
 */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private mergeKey: string | undefined;
  private mergeAt = 0;
  private readonly limit: number;
  /** How long two changes with the same key still count as one. */
  private readonly mergeWindowMs: number;

  constructor(limit = 200, mergeWindowMs = 1200) {
    this.limit = limit;
    this.mergeWindowMs = mergeWindowMs;
  }

  /**
   * Note the value from before a change. Changes that share a `merge` key and
   * come close together, such as the letters of one word or the steps of one
   * nudge, undo as one.
   */
  record(before: T, merge?: string, now = Date.now()): void {
    const merges = merge !== undefined && merge === this.mergeKey && now - this.mergeAt < this.mergeWindowMs;
    this.mergeKey = merge;
    this.mergeAt = now;
    this.future = [];
    if (merges) return;
    this.past.push(before);
    if (this.past.length > this.limit) this.past.shift();
  }

  /** End a run of merged changes, so the next one starts a new step. */
  seal(): void {
    this.mergeKey = undefined;
  }

  undo(current: T): T | undefined {
    const before = this.past.pop();
    if (before === undefined) return undefined;
    this.future.push(current);
    this.seal();
    return before;
  }

  redo(current: T): T | undefined {
    const after = this.future.pop();
    if (after === undefined) return undefined;
    this.past.push(current);
    this.seal();
    return after;
  }

  clear(): void {
    this.past = [];
    this.future = [];
    this.seal();
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }
}
