export const ADMIN_DB_URL =
  process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/postgres';
export const TEST_DB_NAME = process.env.TEST_DB_NAME ?? 'agenda_test';
export const TEST_DB_URL = ADMIN_DB_URL.replace(/\/[^/]*$/, `/${TEST_DB_NAME}`);
