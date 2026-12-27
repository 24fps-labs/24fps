/**
 * In-memory FIFO request queue serialized per TorBox account ID.
 * Designed for an always-running single-node deployment:
 * - Ensures at most 1 job holds a TorBox account's slot at a time.
 * - Prevents duplicate concurrent requests per user (409).
 * - Pushes live `ahead` counts to queued callers whenever queue order shifts.
 * - Cancels queued jobs immediately if the caller disconnects/aborts.
 */

export type QueueProgressEvent =
  | { type: "queued"; ahead: number }
  | { type: "processing" };

export class CdnQueueBusyError extends Error {
  readonly status = 409;
  constructor(message = "A CDN link request is already in progress") {
    super(message);
    this.name = "CdnQueueBusyError";
  }
}

interface InternalJob {
  userId: number;
  queueKey: number;
  controller: AbortController;
  lastReportedAhead: number | null;
  onProgress?: (event: QueueProgressEvent) => void;
  execute: () => void;
  abortFromOutside: () => void;
}

interface AccountQueueState {
  active: InternalJob | null;
  pending: InternalJob[];
}

const DEFAULT_EXECUTION_TIMEOUT_MS = 45_000;

const globalForQueue = globalThis as unknown as {
  __24fpsCdnAccountQueues?: Map<number, AccountQueueState>;
  __24fpsCdnActiveUsers?: Set<number>;
};

const accountQueues = (globalForQueue.__24fpsCdnAccountQueues ??= new Map());
const activeUserIds = (globalForQueue.__24fpsCdnActiveUsers ??= new Set());

function createAbortError(): DOMException {
  return new DOMException("The request was aborted", "AbortError");
}

function getOrCreateQueue(queueKey: number): AccountQueueState {
  let state = accountQueues.get(queueKey);
  if (!state) {
    state = { active: null, pending: [] };
    accountQueues.set(queueKey, state);
  }
  return state;
}

function pruneQueueIfIdle(queueKey: number, state: AccountQueueState) {
  if (!state.active && state.pending.length === 0) {
    accountQueues.delete(queueKey);
  }
}

function notifyPendingPositions(state: AccountQueueState) {
  const baseAhead = state.active ? 1 : 0;
  for (let i = 0; i < state.pending.length; i++) {
    const job = state.pending[i];
    const ahead = baseAhead + i;
    if (job.lastReportedAhead !== ahead) {
      job.lastReportedAhead = ahead;
      try {
        job.onProgress?.({ type: "queued", ahead });
      } catch {}
    }
  }
}

function pumpQueue(queueKey: number) {
  const state = accountQueues.get(queueKey);
  if (!state) return;
  if (state.active) return;

  const nextJob = state.pending.shift();
  if (!nextJob) {
    pruneQueueIfIdle(queueKey, state);
    return;
  }

  state.active = nextJob;
  notifyPendingPositions(state);
  nextJob.execute();
}

export interface EnqueueCdnJobOptions<T> {
  userId: number;
  queueKey: number;
  signal?: AbortSignal;
  timeoutMs?: number;
  onProgress?: (event: QueueProgressEvent) => void;
  run: (jobSignal: AbortSignal, releaseSlot: () => void) => Promise<T>;
}

export function enqueueCdnJob<T>(options: EnqueueCdnJobOptions<T>): Promise<T> {
  const {
    userId,
    queueKey,
    signal,
    timeoutMs = DEFAULT_EXECUTION_TIMEOUT_MS,
    onProgress,
    run,
  } = options;

  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }

  if (activeUserIds.has(userId)) {
    return Promise.reject(new CdnQueueBusyError());
  }

  activeUserIds.add(userId);
  const state = getOrCreateQueue(queueKey);
  const controller = new AbortController();

  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let slotReleased = false;
    let execTimer: ReturnType<typeof setTimeout> | undefined;

    const cleanupUserAndListeners = () => {
      if (execTimer) {
        clearTimeout(execTimer);
        execTimer = undefined;
      }
      signal?.removeEventListener("abort", onOuterAbort);
      activeUserIds.delete(userId);
    };

    const releaseActiveSlot = () => {
      if (slotReleased) return;
      slotReleased = true;
      if (state.active === job) {
        state.active = null;
        pumpQueue(queueKey);
      }
    };

    const finishSuccess = (value: T) => {
      releaseActiveSlot();
      if (settled) return;
      settled = true;
      cleanupUserAndListeners();
      resolve(value);
    };

    const finishError = (err: unknown) => {
      releaseActiveSlot();
      if (settled) return;
      settled = true;
      cleanupUserAndListeners();
      reject(err);
    };

    const abortPendingOrActive = () => {
      if (settled) return;
      settled = true;
      controller.abort();

      const pendingIdx = state.pending.indexOf(job);
      if (pendingIdx !== -1) {
        state.pending.splice(pendingIdx, 1);
        cleanupUserAndListeners();
        notifyPendingPositions(state);
        pruneQueueIfIdle(queueKey, state);
        reject(createAbortError());
        return;
      }

      // Keep the account slot occupied until run() actually settles so rotating
      // TorBox refresh tokens cannot overlap with the next queued job.
      cleanupUserAndListeners();
      reject(createAbortError());
    };

    const onOuterAbort = () => {
      abortPendingOrActive();
    };

    signal?.addEventListener("abort", onOuterAbort, { once: true });

    const job: InternalJob = {
      userId,
      queueKey,
      controller,
      lastReportedAhead: null,
      onProgress,
      abortFromOutside: abortPendingOrActive,
      execute: () => {
        if (settled || controller.signal.aborted) {
          finishError(createAbortError());
          return;
        }

        try {
          onProgress?.({ type: "processing" });
        } catch {}

        if (timeoutMs > 0) {
          execTimer = setTimeout(() => {
            if (settled) return;
            settled = true;
            controller.abort();
            cleanupUserAndListeners();
            reject(new Error("CDN link generation timed out"));
          }, timeoutMs);
          if (typeof execTimer === "object" && "unref" in execTimer) {
            (execTimer as { unref: () => void }).unref();
          }
        }

        (async () => run(controller.signal, releaseActiveSlot))().then(finishSuccess, finishError);
      },
    };

    if (!state.active) {
      state.active = job;
      job.execute();
    } else {
      state.pending.push(job);
      notifyPendingPositions(state);
    }
  });
}

export function getQueueDepth(queueKey: number): { active: boolean; pendingCount: number } {
  const state = accountQueues.get(queueKey);
  if (!state) return { active: false, pendingCount: 0 };
  return {
    active: state.active !== null,
    pendingCount: state.pending.length,
  };
}
