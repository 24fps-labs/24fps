import { dirname, join, resolve } from "path";

const APP_ROOT = resolve(dirname(import.meta.dir));
const LOCAL_DB_DIR = join(APP_ROOT, "lib/db");
const SIBLING_DB_SRC_DIR = resolve(APP_ROOT, "../db/src");

const REQUIRED_FILES = ["schema.ts", "client.ts", "index.ts"] as const;
const SYNC_CHECK_FILES = ["schema.ts", "client.ts"] as const;

const useColor = Boolean(process.stderr.isTTY);
const yellow = (text: string) => (useColor ? `\x1b[33m${text}\x1b[0m` : text);
const bold = (text: string) => (useColor ? `\x1b[1m${text}\x1b[0m` : text);

async function main() {
  try {
    const missing: string[] = [];
    for (const file of REQUIRED_FILES) {
      if (!(await Bun.file(join(LOCAL_DB_DIR, file)).exists())) {
        missing.push(`lib/db/${file}`);
      }
    }

    const outOfSync: string[] = [];
    for (const file of SYNC_CHECK_FILES) {
      const sourceFile = Bun.file(join(SIBLING_DB_SRC_DIR, file));
      const localFile = Bun.file(join(LOCAL_DB_DIR, file));
      if ((await sourceFile.exists()) && (await localFile.exists())) {
        const [sourceText, localText] = await Promise.all([
          sourceFile.text(),
          localFile.text(),
        ]);
        if (sourceText !== localText) {
          outOfSync.push(file);
        }
      }
    }

    console.warn("");
    console.warn(
      yellow(
        `${bold("[db check]")} Reminder: make sure you have pushed/migrated the database (bun run db:push OR db:generate -> db:migrate) and emitted files (bun run emit) from the db repo.`
      )
    );

    if (missing.length > 0) {
      console.warn(
        yellow(
          `${bold("[db check]")} Missing emitted DB files: ${missing.join(", ")}. Run "bun run emit" in the db repo.`
        )
      );
    }

    if (outOfSync.length > 0) {
      console.warn(
        yellow(
          `${bold("[db check]")} Local lib/db is out of sync with ../db/src (${outOfSync.join(", ")}). Run "bun run emit" in the db repo.`
        )
      );
    }

    console.warn("");
  } catch {
    console.warn(
      "[db check] Reminder: make sure you have pushed/migrated and emitted DB files from the db repo."
    );
  }
}

await main();
