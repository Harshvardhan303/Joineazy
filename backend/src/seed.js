import bcrypt from 'bcryptjs';
import { q } from './db.js';
// Professors are never self-registered: the first admin is seeded from env vars.
export async function seedAdmin() {
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: pw } = process.env;
  if (!email || !pw) return;
  const hash = await bcrypt.hash(pw, 12);
  await q(
    `insert into users (name,email,password_hash,role) values ('Professor',lower($1),$2,'admin') on conflict (email) do nothing`,
    [email, hash]
  );
}
