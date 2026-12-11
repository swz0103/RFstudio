/** One exclusive asynchronous workspace operation. Reject overlapping commands rather than
 * queue stale UI actions. No browser dependency, no hidden global state. */
export class WorkspaceTransaction {
  private running = false;
  get busy(): boolean { return this.running; }
  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.running) throw Error('工作區正在處理其他作業，請稍後再試');
    this.running = true;
    try { return await task(); }
    finally { this.running = false; }
  }
}
