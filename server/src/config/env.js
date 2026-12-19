// Central place for environment variables. Never read process.env elsewhere.
import 'dotenv/config';

const parseOrigins = (raw) => {
  const list = String(raw || 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean);
  return list.length === 1 ? list[0] : list;
};

// Never sign tokens with a well-known default in production (Docker/Render set NODE_ENV=production):
// fail loudly at startup instead of silently issuing forgeable tokens. Local dev gets a dev secret.
const DEV_JWT_SECRET = 'dev-secret-change-me';
const isProduction = process.env.NODE_ENV === 'production';
const jwtSecret = process.env.JWT_SECRET || (isProduction ? '' : DEV_JWT_SECRET);
if (!jwtSecret) throw new Error('JWT_SECRET must be set when NODE_ENV=production');
if (jwtSecret === DEV_JWT_SECRET) {
  console.warn('[env] JWT_SECRET is not set — using an insecure dev default. Set JWT_SECRET before deploying.');
}

export const env = Object.freeze({
  port: Number(process.env.PORT) || 4000,
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/collab_editor',
  jwtSecret,
  clientOrigin: parseOrigins(process.env.CLIENT_ORIGIN),
  groqKey: process.env.GROQ_API_KEY || '',
  aiModel: process.env.AI_MODEL || 'openai/gpt-oss-20b', // Groq free-tier fast model
  groqBaseUrl: process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1', // or http://127.0.0.1:11434/v1 for local Ollama
  // Minutes between automatic version snapshots of active rooms; 0 disables.
  autoSnapshotMinutes: process.env.AUTO_SNAPSHOT_MINUTES !== undefined ? Number(process.env.AUTO_SNAPSHOT_MINUTES) : 5,
  // Optional: enables Redis pub/sub so multiple server instances share rooms.
  redisUrl: process.env.REDIS_URL || '',
});
