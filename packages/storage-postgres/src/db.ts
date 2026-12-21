import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from './schema.js';

const defaultMigrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url));

export function createFabricDatabase(options: { dataDir?: string } = {}) {
  const client = new PGlite(options.dataDir ?? 'memory://');
  const db = drizzle(client, { schema });
  return { client, db };
}

export type FabricDatabase = ReturnType<typeof createFabricDatabase>['db'];

export async function initializeFabricDatabase(
  options: { dataDir?: string; migrationsFolder?: string } = {},
) {
  if (options.dataDir && options.dataDir !== 'memory://') {
    await mkdir(dirname(resolve(options.dataDir)), { recursive: true });
  }
  const { client, db } = createFabricDatabase({ dataDir: options.dataDir });
  await migrate(db, { migrationsFolder: options.migrationsFolder ?? defaultMigrationsFolder });
  return { client, db };
}
