import { describe, expect, test } from "bun:test";
import type { NeonQueryFunction } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { createOrVoteMediaRequest } from "../lib/db";
import * as schema from "../lib/db/schema";

describe("createOrVoteMediaRequest Drizzle query construction", () => {
  test("does not throw 'No values to set' when userNote is null, empty, or whitespace", async () => {
    const executedQueries: string[] = [];

    const fakeClient = (async (query: string) => {
      executedQueries.push(query);
      return [];
    }) as unknown as NeonQueryFunction<false, false>;

    const fakeDb = drizzle({ client: fakeClient, schema });

    const runWithMockTx = async (userNote: string | null | undefined) => {
      const mockDb = {
        select: () => ({
          from: () => ({
            innerJoin: () => ({
              innerJoin: () => ({
                innerJoin: () => ({
                  where: () => ({
                    limit: async () => [],
                  }),
                }),
              }),
            }),
          }),
        }),
        transaction: async (
          fn: (tx: typeof fakeDb) => Promise<unknown>
        ) => {
          const fakeTx = {
            insert: (table: unknown) => {
              const realBuilder = fakeDb.insert(table as typeof schema.mediaRequests);
              return {
                values: (vals: unknown) => {
                  const withValues = realBuilder.values(vals as never);
                  return {
                    onConflictDoNothing: (opts?: unknown) => {
                      const query = withValues.onConflictDoNothing(opts as never);
                      const sqlText = query.toSQL().sql;
                      executedQueries.push(sqlText);
                      if (table === schema.mediaRequests) {
                        return {
                          returning: async () => [
                            {
                              id: 77,
                              tmdbId: 550,
                              mediaType: "movie",
                              title: "Fight Club",
                            },
                          ],
                        };
                      }
                      return Promise.resolve([]);
                    },
                    onConflictDoUpdate: (opts: unknown) => {
                      const query = withValues.onConflictDoUpdate(opts as never);
                      executedQueries.push(query.toSQL().sql);
                      return Promise.resolve([]);
                    },
                  };
                },
              };
            },
            select: () => ({
              from: () => ({
                where: async () => [{ count: 1 }],
              }),
            }),
          };
          return fn(fakeTx as unknown as typeof fakeDb);
        },
      };

      return createOrVoteMediaRequest(
        {
          userId: 1,
          tmdbId: 550,
          mediaType: "movie",
          title: "Fight Club",
          userNote,
        },
        mockDb as unknown as Parameters<typeof createOrVoteMediaRequest>[1]
      );
    };

    const resNull = await runWithMockTx(null);
    expect(resNull.outcome).toBe("created");

    const resWhitespace = await runWithMockTx("   ");
    expect(resWhitespace.outcome).toBe("created");

    const resWithNote = await runWithMockTx("4K HDR please");
    expect(resWithNote.outcome).toBe("created");

    expect(
      executedQueries.some((q) => q.includes('insert into "media_request_votes"') && q.includes("do nothing"))
    ).toBe(true);
    expect(
      executedQueries.some((q) => q.includes('insert into "media_request_votes"') && q.includes("do update"))
    ).toBe(true);
  });
});
