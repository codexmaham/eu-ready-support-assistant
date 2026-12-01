import { config as loadEnv } from 'dotenv';
import { resolve } from 'node:path';

// Cwd is apps/api when the package scripts run. The repo-root file is a
// convenience for people who only copy .env.example once. Existing process
// env (CI, the shell) wins over both files.
loadEnv({ path: resolve(process.cwd(), '.env') });
loadEnv({ path: resolve(process.cwd(), '../../.env') });
