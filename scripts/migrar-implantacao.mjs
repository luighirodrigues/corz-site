import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { fileURLToPath } from "node:url";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL não definida.");

const sql = postgres(process.env.DATABASE_URL, { max: 1, connect_timeout: 10 });
try {
  await sql`select pg_advisory_lock(743162221)`;
  await migrate(drizzle(sql), {
    migrationsFolder: fileURLToPath(new URL("../drizzle/", import.meta.url)),
  });
  console.log("Migrações CORZ verificadas.");
} catch {
  console.error("Falha ao aplicar as migrações CORZ. O servidor web não foi iniciado.");
  process.exitCode = 1;
} finally {
  await sql.end();
}
