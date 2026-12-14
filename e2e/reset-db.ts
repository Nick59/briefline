// Gives each e2e run an empty database; the app migrates it when the server starts.
import pg from 'pg';

const url = new URL(process.env.E2E_DATABASE_URL ?? '');
const database = url.pathname.slice(1);
if (!/^[\w-]+$/.test(database)) throw new Error('E2E_DATABASE_URL must name a database');

const admin = new pg.Client({ connectionString: new URL('/postgres', url).href });
await admin.connect();
const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [database]);
if (!rowCount) await admin.query(`CREATE DATABASE "${database}"`);
await admin.end();

const client = new pg.Client({ connectionString: url.href });
await client.connect();
await client.query('DROP SCHEMA IF EXISTS public CASCADE');
await client.query('DROP SCHEMA IF EXISTS drizzle CASCADE');
await client.query('CREATE SCHEMA public');
await client.end();
