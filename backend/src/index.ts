import app from './app';
import { config } from './lib/config';
import { seed } from './seed';
import { resumeConversions } from './lib/transcode';

// Long-running server (Docker / local). On Vercel, api/index.ts serves the same app as a function.
seed()
  .catch((e) => console.error('Seed failed', e))
  .finally(() => {
    app.listen(config.port, () => console.log(`API listening on :${config.port}`));
    resumeConversions().catch((e) => console.error('Could not resume conversions', e));
  });
