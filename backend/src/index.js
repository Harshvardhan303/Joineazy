import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { migrate } from './db.js';
import { seedAdmin } from './seed.js';
import auth from './routes/auth.js';
import groups from './routes/groups.js';
import assignments from './routes/assignments.js';
import admin from './routes/admin.js';

if ((process.env.JWT_SECRET || '').length < 32) {
  console.error('JWT_SECRET must be set and at least 32 characters.');
  process.exit(1);
}
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: (process.env.CORS_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean), methods: ['GET', 'POST', 'PUT', 'DELETE'] }));
app.use(express.json({ limit: '10kb' }));
app.use('/api', rateLimit({ windowMs: 15 * 60e3, limit: 300, standardHeaders: true, legacyHeaders: false }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60e3, limit: 25, standardHeaders: true, legacyHeaders: false }), auth);
app.use('/api/groups', groups);
app.use('/api/assignments', assignments);
app.use('/api/admin', admin);

app.use((_req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
  console.error(err); // details stay in server logs, never in responses
  res.status(500).json({ error: 'Something went wrong on our side' });
});

await migrate();
await seedAdmin();
app.listen(process.env.PORT || 4000, () => console.log('handin api ready'));
