// Server entry point.
import http from 'http';
import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import routes from './routes/index.js';
import { errorHandler } from './middleware/errorHandler.js';
import { attachWebSocketServer } from './sync/wsServer.js';
import { flushAll } from './services/persistence.service.js';
import { startAutoSnapshots } from './services/snapshot.service.js';
import { initPubSub, closePubSub } from './sync/pubsub.js';

const app = express();
app.use(cors({ origin: env.clientOrigin }));
app.use(express.json({ limit: '1mb' }));
app.use('/api', routes);
app.use(errorHandler);

const server = http.createServer(app);
attachWebSocketServer(server); // same port: HTTP + ws://.../ws/<roomId>

await connectDB();
await initPubSub();
server.listen(env.port, () => console.log(`[server] http://localhost:${env.port}`));
startAutoSnapshots(); // periodic Version rows for active rooms

// Persist buffered edits before exiting.
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    await flushAll().catch(console.error);
    await closePubSub().catch(console.error);
    process.exit(0);
  });
}
