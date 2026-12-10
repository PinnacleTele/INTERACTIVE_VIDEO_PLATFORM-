import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { config } from './lib/config';
import { errorHandler } from './lib/errors';
import { requireAuth, requireSuperAdmin, denySuperAdminWrite } from './middleware/auth';
import { prisma } from './lib/prisma';
import { seed } from './seed';
import { resumeConversions } from './lib/transcode';
import auth from './routes/auth';
import admin from './routes/admin';
import users from './routes/users';
import organization from './routes/organization';
import videos from './routes/videos';
import projects from './routes/projects';
import resources from './routes/resources';
import tags from './routes/tags';
import analytics from './routes/analytics';
import publicRoutes from './routes/public';
import media from './routes/media';

const app = express();
app.set('trust proxy', true);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: false }));
app.use(cors({ origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(','), credentials: false }));
app.use(express.json({ limit: '25mb' }));
app.use(morgan('tiny'));

app.get('/api/health', async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ ok: true });
});

app.use('/api/auth', auth);
app.use('/api/public', publicRoutes);
app.use('/api/media', media);
app.use('/api/admin', requireAuth, requireSuperAdmin, admin);
app.use('/api/users', requireAuth, users);
app.use('/api/organization', requireAuth, organization);
app.use('/api/videos', requireAuth, denySuperAdminWrite, videos);
app.use('/api/projects', requireAuth, denySuperAdminWrite, projects);
app.use('/api/resources', requireAuth, denySuperAdminWrite, resources);
app.use('/api/tags', requireAuth, tags);
app.use('/api/analytics', requireAuth, analytics);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
app.use(errorHandler);

seed()
  .catch((e) => console.error('Seed failed', e))
  .finally(() => {
    app.listen(config.port, () => console.log(`API listening on :${config.port}`));
    resumeConversions().catch((e) => console.error('Could not resume conversions', e));
  });
