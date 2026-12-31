import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const ROOT = path.resolve(__dirname, "../..");
const MIGRATIONS = path.join(ROOT, "prisma/migrations");
const NEW_MIGRATION = "20261231010000_artist_profile_public_catalog";

function migrationSql(except?: string) {
  return fs
    .readdirSync(MIGRATIONS)
    .filter((name) => fs.existsSync(path.join(MIGRATIONS, name, "migration.sql")))
    .filter((name) => name !== except)
    .sort()
    .map((name) => fs.readFileSync(path.join(MIGRATIONS, name, "migration.sql"), "utf8"))
    .join("\n");
}

describe("Additive public catalog migration", { timeout: 20_000 }, () => {
  it("keeps existing ArtistProfile rows unpublished after the additive change", async () => {
    const db = new PGlite();
    await db.waitReady;
    await db.exec(migrationSql(NEW_MIGRATION));
    await db.exec(`
      INSERT INTO "Actor" ("actorRef") VALUES ('moc:actor:preexistente');
      INSERT INTO "ArtistProfile" (
        "id","actorRef","artisticName","username","biography","verified","createdAt","updatedAt"
      ) VALUES (
        'prof_pre','moc:actor:preexistente','Banda Previa','bandaprevia','Bio previa', false, NOW(), NOW()
      );
    `);

    await db.exec(fs.readFileSync(path.join(MIGRATIONS, NEW_MIGRATION, "migration.sql"), "utf8"));
    const result = await db.query<{
      artisticName: string;
      username: string;
      publicSlug: string | null;
      published: boolean;
    }>(`SELECT "artisticName", username, "publicSlug", published FROM "ArtistProfile" WHERE id = 'prof_pre'`);

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      artisticName: "Banda Previa",
      username: "bandaprevia",
      publicSlug: null,
      published: false,
    });
    await db.close();
  });
});
