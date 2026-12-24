import bcrypt from 'bcryptjs';
import { q } from './db.js';
// Professors are never self-registered: the first admin is seeded from env vars.
export async function seedAdmin() {
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: pw, ADMIN_NAME: name = 'Professor' } = process.env;
  if (!email || !pw) return;
  const exists = await q('select id from users where email=lower($1)', [email]);
  let adminId = exists.rows[0]?.id;
  if (!adminId) {
    const hash = await bcrypt.hash(pw, 12);
    const ins = await q(
      `insert into users (name,email,password_hash,role) values ($1,lower($2),$3,'admin') on conflict (email) do nothing returning id`,
      [name, email, hash]
    );
    adminId = ins.rows[0]?.id;
  }
  // Assign any orphaned migrated default course (from Task 1 -> Task 2) to the seeded professor.
  if (adminId) {
    await q('update courses set professor_id=$1 where professor_id is null', [adminId]);
  }
}
