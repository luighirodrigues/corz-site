import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import postgres from "postgres";

test("banco descartável contém exatamente as migrações do aplicativo", async () => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, connect_timeout: 5 });
  try {
    const diario = JSON.parse(
      await readFile(new URL("../../drizzle/meta/_journal.json", import.meta.url), "utf8"),
    ) as { entries: { when: number }[] };
    const aplicadas = await sql<{ criada: string }[]>`
      select created_at::text as criada
      from drizzle.__drizzle_migrations
      order by created_at
    `;
    assert.deepEqual(
      aplicadas.map(({ criada }) => Number(criada)),
      diario.entries.map(({ when }) => when),
    );
  } finally {
    await sql.end();
  }
});
