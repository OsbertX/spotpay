import fs from "node:fs";
import path from "node:path";
import { db } from "./pool";

async function migrate(): Promise<void> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const directory = path.resolve(process.cwd(), "src/database/migrations");
    const files = fs.readdirSync(directory).filter((file) => file.endsWith(".sql")).sort();

    for (const filename of files) {
      const exists = await client.query(
        "SELECT 1 FROM schema_migrations WHERE filename = $1",
        [filename]
      );
      if (exists.rowCount) continue;

      const sql = fs.readFileSync(path.join(directory, filename), "utf8");
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (filename) VALUES ($1)", [filename]);
      console.info("Applied migration:", filename);
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await db.end();
  }
}

migrate().catch((error: unknown) => {
  console.error("Database migration failed:", error);
  process.exit(1);
});
