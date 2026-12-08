// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const db = new PGlite();
const userId = "00000000-0000-4000-8000-000000000001";
const migration = readFileSync(new URL("../../drizzle/migrations/0007_verified_admin_email_access.sql", import.meta.url), "utf8");

async function createUser(email: string, verified: boolean) {
  await db.query("INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ($1,$2,$3)", [userId, email, verified ? "2026-12-07T00:00:00Z" : null]);
}
async function adminCount() {
  const result = await db.query<{ count: number }>("SELECT count(*)::int AS count FROM public.user_roles WHERE user_id=$1 AND role='admin'", [userId]);
  return result.rows[0]?.count;
}

beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);
    CREATE TABLE public.user_roles(user_id uuid NOT NULL,role text NOT NULL, UNIQUE(user_id,role));`);
  await db.exec(migration);
}, 30000);
beforeEach(async () => { await db.exec("TRUNCATE auth.users,public.user_roles"); });
afterAll(async () => { await db.close(); });

describe("Accès administrateur par email vérifié", () => {
  it.each(["entrejfk@gmail.com", "minexediii@gmail.com"])("accorde admin au compte confirmé %s", async (email) => {
    await createUser(email, true);
    expect(await adminCount()).toBe(1);
  });
  it.each(["entrejfk@gmail.com", "minexediii@gmail.com"])("attend la confirmation de %s, puis accorde admin une seule fois", async (email) => {
    await createUser(email, false);
    expect(await adminCount()).toBe(0);
    await db.query("UPDATE auth.users SET email_confirmed_at='2026-12-07' WHERE id=$1", [userId]);
    await db.query("UPDATE auth.users SET email_confirmed_at='2026-12-07' WHERE id=$1", [userId]);
    expect(await adminCount()).toBe(1);
  });
  it("ne donne pas admin à un autre email confirmé", async () => {
    await createUser("ordinary@example.test", true);
    expect(await adminCount()).toBe(0);
  });
  it("retire admin si l’email autorisé est remplacé", async () => {
    await createUser("minexediii@gmail.com", true);
    expect(await adminCount()).toBe(1);
    await db.query("UPDATE auth.users SET email='ordinary@example.test' WHERE id=$1", [userId]);
    expect(await adminCount()).toBe(0);
  });
  it("retire admin si la confirmation est annulée", async () => {
    await createUser("entrejfk@gmail.com", true);
    expect(await adminCount()).toBe(1);
    await db.query("UPDATE auth.users SET email_confirmed_at=NULL WHERE id=$1", [userId]);
    expect(await adminCount()).toBe(0);
  });
});