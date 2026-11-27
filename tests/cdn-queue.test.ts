import { describe, test, expect } from "bun:test";
import {
  CdnQueueBusyError,
  enqueueCdnJob,
  getQueueDepth,
  type QueueProgressEvent,
} from "../lib/cdn-queue";

function deferred<T>() {
  let resolve!: (val: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("In-memory per-account FIFO CDN queue", () => {
  test("serializes requests on the same queueKey and streams live ahead counts", async () => {
    const accountKey = 1001;
    const events2: QueueProgressEvent[] = [];
    const events3: QueueProgressEvent[] = [];
    const executionOrder: number[] = [];

    const gate1 = deferred<string>();
    const gate2 = deferred<string>();
    const gate3 = deferred<string>();

    const p1 = enqueueCdnJob({
      userId: 1,
      queueKey: accountKey,
      run: async () => {
        executionOrder.push(1);
        return gate1.promise;
      },
    });

    const p2 = enqueueCdnJob({
      userId: 2,
      queueKey: accountKey,
      onProgress: (ev) => events2.push(ev),
      run: async () => {
        executionOrder.push(2);
        return gate2.promise;
      },
    });

    const p3 = enqueueCdnJob({
      userId: 3,
      queueKey: accountKey,
      onProgress: (ev) => events3.push(ev),
      run: async () => {
        executionOrder.push(3);
        return gate3.promise;
      },
    });

    expect(getQueueDepth(accountKey)).toEqual({ active: true, pendingCount: 2 });
    expect(events2).toEqual([{ type: "queued", ahead: 1 }]);
    expect(events3).toEqual([{ type: "queued", ahead: 2 }]);
    expect(executionOrder).toEqual([1]);

    gate1.resolve("url-1");
    expect(await p1).toBe("url-1");

    await Promise.resolve();
    expect(events2).toEqual([
      { type: "queued", ahead: 1 },
      { type: "processing" },
    ]);
    expect(events3).toEqual([
      { type: "queued", ahead: 2 },
      { type: "queued", ahead: 1 },
    ]);
    expect(executionOrder).toEqual([1, 2]);

    gate2.resolve("url-2");
    expect(await p2).toBe("url-2");

    await Promise.resolve();
    expect(events3).toEqual([
      { type: "queued", ahead: 2 },
      { type: "queued", ahead: 1 },
      { type: "processing" },
    ]);
    expect(executionOrder).toEqual([1, 2, 3]);

    gate3.resolve("url-3");
    expect(await p3).toBe("url-3");
    expect(getQueueDepth(accountKey)).toEqual({ active: false, pendingCount: 0 });
  });

  test("executes different TorBox accounts in parallel independently", async () => {
    const gA = deferred<string>();
    const gB = deferred<string>();
    const started: string[] = [];

    const pA = enqueueCdnJob({
      userId: 11,
      queueKey: 2001,
      run: async () => {
        started.push("A");
        return gA.promise;
      },
    });

    const pB = enqueueCdnJob({
      userId: 12,
      queueKey: 2002,
      run: async () => {
        started.push("B");
        return gB.promise;
      },
    });

    expect(started).toEqual(["A", "B"]);
    gB.resolve("done-B");
    gA.resolve("done-A");
    expect(await Promise.all([pA, pB])).toEqual(["done-A", "done-B"]);
  });

  test("cancelling a queued request updates jobs behind it and skips running the cancelled task", async () => {
    const accountKey = 3001;
    const gate1 = deferred<string>();
    const abort2 = new AbortController();
    const events3: QueueProgressEvent[] = [];
    let ran2 = false;

    const p1 = enqueueCdnJob({
      userId: 21,
      queueKey: accountKey,
      run: async () => gate1.promise,
    });

    const p2 = enqueueCdnJob({
      userId: 22,
      queueKey: accountKey,
      signal: abort2.signal,
      run: async () => {
        ran2 = true;
        return "should-not-run";
      },
    });

    const p3 = enqueueCdnJob({
      userId: 23,
      queueKey: accountKey,
      onProgress: (ev) => events3.push(ev),
      run: async () => "url-3",
    });

    expect(events3).toEqual([{ type: "queued", ahead: 2 }]);

    abort2.abort();
    await expect(p2).rejects.toThrow("aborted");

    // Job 3 immediately moves up to ahead: 1!
    expect(events3).toEqual([
      { type: "queued", ahead: 2 },
      { type: "queued", ahead: 1 },
    ]);

    gate1.resolve("url-1");
    expect(await p1).toBe("url-1");
    expect(await p3).toBe("url-3");
    expect(ran2).toBe(false);
  });

  test("rejects duplicate concurrent request from the same user with CdnQueueBusyError", async () => {
    const gate = deferred<string>();
    const p1 = enqueueCdnJob({
      userId: 31,
      queueKey: 4001,
      run: async () => gate.promise,
    });

    const pDup = enqueueCdnJob({
      userId: 31,
      queueKey: 4002,
      run: async () => "never",
    });

    await expect(pDup).rejects.toBeInstanceOf(CdnQueueBusyError);
    gate.resolve("ok");
    expect(await p1).toBe("ok");
  });
});
