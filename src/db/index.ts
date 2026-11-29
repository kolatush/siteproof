import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? "postgres://siteproof:siteproof@localhost:5432/siteproof";

declare global {
  // eslint-disable-next-line no-var
  var __sp_pool: Pool | undefined;
}

export const pool = globalThis.__sp_pool ?? new Pool({ connectionString: url, max: process.env.VERCEL ? 3 : 10 });
if (process.env.NODE_ENV !== "production") globalThis.__sp_pool = pool;

export const db = drizzle(pool, { schema });
export type DB = typeof db;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export { schema };
