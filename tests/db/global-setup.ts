/**
 * Prepara un database PostgreSQL pulito per i test di sicurezza:
 * shim Supabase + tutte le migrazioni in ordine.
 * Richiede un PostgreSQL raggiungibile (default: postgres://postgres:postgres@localhost:5432).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { ADMIN_DB_URL, TEST_DB_NAME, TEST_DB_URL } from './config';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export default async function setup() {
  const admin = new pg.Client({ connectionString: ADMIN_DB_URL });
  await admin.connect();
  await admin.query(`drop database if exists ${TEST_DB_NAME} with (force)`);
  await admin.query(`create database ${TEST_DB_NAME}`);
  await admin.end();

  const db = new pg.Client({ connectionString: TEST_DB_URL });
  await db.connect();
  db.on('notice', () => {});
  await db.query(readFileSync(join(root, 'tests/db/supabase-shim.sql'), 'utf8'));
  const dir = join(root, 'supabase/migrations');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    try {
      await db.query(readFileSync(join(dir, file), 'utf8'));
    } catch (err) {
      throw new Error(`Migrazione fallita: ${file}: ${(err as Error).message}`);
    }
  }
  await db.end();
}
