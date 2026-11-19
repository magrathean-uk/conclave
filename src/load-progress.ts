export interface LoadTask { url: string; label: string; received: number; total: number | null; phase: 'download' | 'decode' | 'complete' | 'error' }
export type StartupLoadLane = 'cast' | 'world';
export type StartupLoadScheduler = <T>(lane: StartupLoadLane, task: () => Promise<T>, signal?: AbortSignal) => Promise<T>;
export type StartupLoadCoordinator = StartupLoadScheduler & { finishCastPhase: () => void };
const tasks = new Map<string, LoadTask>();
let listener: (() => void) | null = null;

/** Keep model parsing and texture preparation bounded while cast and woodland
 * requests overlap. Cast jobs get the next free slot so bystanders are ready
 * promptly. Once cast loading ends, woodland returns to its original fanout.
 */
export function createStartupLoadScheduler(): StartupLoadCoordinator {
  const limits: Record<StartupLoadLane, number> = { cast: 2, world: 3 };
  const active: Record<StartupLoadLane, number> = { cast: 0, world: 0 };
  const waiting: Array<{
    lane: StartupLoadLane;
    task: () => Promise<unknown>;
    signal?: AbortSignal;
    resolve: (value: unknown) => void;
    reject: (reason: unknown) => void;
    onAbort?: () => void;
  }> = [];
  let activeTotal = 0;
  let castPhase = true;

  const pump = (): void => {
    while (activeTotal < (castPhase ? 5 : Number.POSITIVE_INFINITY)) {
      const available = (lane: StartupLoadLane): number => waiting.findIndex(job =>
        job.lane === lane && active[lane] < (lane === 'world' && !castPhase ? Number.POSITIVE_INFINITY : limits[lane]) && !job.signal?.aborted);
      const castIndex = available('cast');
      const index = castIndex >= 0 ? castIndex : available('world');
      if (index < 0) return;

      const job = waiting.splice(index, 1)[0];
      job.signal?.removeEventListener('abort', job.onAbort!);
      active[job.lane]++;
      activeTotal++;
      void Promise.resolve().then(job.task).then(job.resolve, job.reject).finally(() => {
        active[job.lane]--;
        activeTotal--;
        pump();
      });
    }
  };

  const schedule = (<T>(lane: StartupLoadLane, task: () => Promise<T>, signal?: AbortSignal) => new Promise<T>((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason ?? new Error('Startup loading cancelled.')); return; }
    const job = {
      lane, task: task as () => Promise<unknown>, signal,
      resolve: resolve as (value: unknown) => void,
      reject,
      onAbort: undefined as (() => void) | undefined,
    };
    job.onAbort = () => {
      const index = waiting.indexOf(job);
      if (index < 0) return;
      waiting.splice(index, 1);
      reject(signal?.reason ?? new Error('Startup loading cancelled.'));
      pump();
    };
    signal?.addEventListener('abort', job.onAbort, { once: true });
    if (signal?.aborted) job.onAbort();
    else { waiting.push(job); pump(); }
  })) as StartupLoadCoordinator;
  schedule.finishCastPhase = (): void => { castPhase = false; pump(); };
  return schedule;
}

export function observeLoads(callback: (() => void) | null): void { listener = callback; }
export function loadSnapshot(): LoadTask[] { return [...tasks.values()].map(task => ({ ...task })); }
export function updateLoad(key: string, update: Partial<LoadTask>): void {
  tasks.set(key, { url: key, label: key.split('/').pop() ?? 'Model', received: 0, total: null, phase: 'download', ...tasks.get(key), ...update });
  listener?.();
}

/** Fixed preparation work units: download + decode for every planned cast
 * model, one woodland assembly, and one final scene setup. This measures
 * preparation steps, not elapsed time or the percentage of all network bytes.
 * Queued models contribute zero; unknown-length downloads complete at decode.
 */
export function preparationPercent(plannedCastUrls: readonly string[], loads: readonly LoadTask[], stage: 'cast' | 'woodland' | 'renderer', ready = false): number {
  if (ready) return 100;
  const byUrl = new Map(loads.map(task => [task.url, task]));
  let completed = 0;
  for (const url of plannedCastUrls) {
    const task = byUrl.get(url);
    if (!task) continue;
    const downloaded = task.phase === 'decode' || task.phase === 'complete' ? 1 : task.total && task.total > 0 ? Math.min(1, Math.max(0, task.received / task.total)) : 0;
    completed += downloaded + (task.phase === 'complete' ? 1 : 0);
  }
  if (stage !== 'cast') completed = plannedCastUrls.length * 2;
  if (stage === 'renderer') completed += 1;
  return Math.min(99, Math.floor(completed / (plannedCastUrls.length * 2 + 2) * 100));
}

// Only trust Content-Length for identity responses: fetch streams decoded bytes.
export async function readModelResponse(response: Response, progress: (received: number, total: number | null) => void): Promise<ArrayBuffer> {
  const length = Number(response.headers.get('content-length'));
  const encoding = response.headers.get('content-encoding');
  const total = (!encoding || encoding === 'identity') && Number.isSafeInteger(length) && length > 0 ? length : null;
  if (!response.body) throw new Error('The model response has no readable body.');
  const reader = response.body.getReader();
  const target = total === null ? null : new Uint8Array(total);
  const chunks: Uint8Array[] = [];
  let received = 0;
  progress(0, total);
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (target) {
        if (received + value.byteLength > target.length) throw new Error('The model response exceeded its declared length.');
        target.set(value, received);
      } else chunks.push(value);
      received += value.byteLength;
      progress(received, total);
    }
    if (total !== null && received !== total) throw new Error('The model download was incomplete. Please retry.');
    if (target) return target.buffer;
    const result = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.byteLength; }
    return result.buffer;
  } catch (error) {
    await reader.cancel(error).catch(() => {});
    throw error;
  } finally { reader.releaseLock(); }
}

export interface DownloadOptions { signal?: AbortSignal; idleMs?: number; deadlineMs?: number; fetcher?: typeof fetch }
export async function loadSceneData(url: string, options: DownloadOptions = {}): Promise<unknown> {
  const bytes = await withDownload(url, options, async (signal, tick, fetcher) => {
    const response = await fetcher(url, { signal });
    if (!response.ok) throw new Error(`Unable to load scene.json (${response.status}).`);
    return readModelResponse(response, () => tick());
  });
  return JSON.parse(new TextDecoder().decode(bytes));
}
export async function withDownload<T>(url: string, options: DownloadOptions, read: (signal: AbortSignal, tick: () => void, fetcher: typeof fetch) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const online = !/^(blob:|data:)/i.test(url);
  let idle: ReturnType<typeof setTimeout> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const abort = () => controller.abort(options.signal?.reason);
  const resetIdle = () => {
    clearTimeout(idle);
    if (online) idle = setTimeout(() => controller.abort(new Error('No model data arrived for 90 seconds. Check your connection and retry.')), options.idleMs ?? 90_000);
  };
  options.signal?.addEventListener('abort', abort, { once: true });
  if (options.signal?.aborted) abort();
  resetIdle();
  if (online) deadline = setTimeout(() => controller.abort(new Error('The model download took too long. Check your connection and retry.')), options.deadlineMs ?? 20 * 60_000);
  try {
    return await read(controller.signal, resetIdle, options.fetcher ?? fetch);
  } catch (error) { updateLoad(url, { phase: 'error' }); throw controller.signal.aborted ? controller.signal.reason : error; }
  finally { clearTimeout(idle); clearTimeout(deadline); options.signal?.removeEventListener('abort', abort); }
}
export async function downloadModel(url: string, options: DownloadOptions = {}): Promise<ArrayBuffer> {
  return withDownload(url, options, async (signal, tick, fetcher) => {
    const response = await fetcher(url, { signal });
    if (!response.ok) throw new Error(`Unable to download a scene model (${response.status} ${response.statusText}).`);
    return readModelResponse(response, (received, total) => { tick(); updateLoad(url, { received, total, phase: 'download' }); });
  });
}

// Wait for in-flight jobs on failure, but never start another queued model.
export async function mapConcurrent<T, R>(items: readonly T[], limit: number, action: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0, failed = false;
  let failure: unknown;
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, async () => {
    while (!failed && next < items.length) {
      const index = next++;
      try { results[index] = await action(items[index], index); }
      catch (error) { if (!failed) failure = error; failed = true; }
    }
  }));
  if (failed) throw failure;
  return results;
}
