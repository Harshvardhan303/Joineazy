// Local development database with zero installs: a real Postgres (PGlite, compiled to WASM)
// served over the normal wire protocol, so the API connects to it exactly like any Postgres.
// Data persists in backend/.devdb. For production use a hosted Postgres (Neon, Supabase, Render).
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { fileURLToPath } from 'node:url';

const port = Number(process.env.DEV_DB_PORT) || 5432;
const dir = fileURLToPath(new URL('../.devdb', import.meta.url));
const db = await PGlite.create(dir);
const server = new PGLiteSocketServer({ db, port, host: '127.0.0.1' });
await server.start();
console.log(`dev postgres ready on 127.0.0.1:${port} (data in backend/.devdb)`);
console.log(`DATABASE_URL=postgres://postgres:postgres@localhost:${port}/postgres`);
const stop = async () => { await server.stop(); await db.close(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
