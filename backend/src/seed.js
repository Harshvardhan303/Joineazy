import bcrypt from 'bcryptjs';
import { q } from './db.js';
// Professors are never self-registered: the first admin is seeded from env vars.
export async function seedAdmin() {
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: pw, ADMIN_NAME: name = 'Professor' } = process.env;
  if (!email || !pw) return;
  const exists = await q('select 1 from users where email=lower($1)', [email]);
  if (exists.rowCount) return; // skip the bcrypt cost on every restart
  const hash = await bcrypt.hash(pw, 12);
  await q(
    `insert into users (name,email,password_hash,role) values ($1,lower($2),$3,'admin') on conflict (email) do nothing`,
    [name, email, hash]
  );
}
