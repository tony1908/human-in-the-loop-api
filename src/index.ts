import 'dotenv/config';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { serve } from '@hono/node-server';
import { suiToMist } from 'x402-sui';

import { InMemoryTaskRepository } from './infrastructure/repositories/in-memory-task-repo.js';
import { InMemorySessionRepository } from './infrastructure/repositories/in-memory-session-repo.js';
import { InMemoryAgentRepository } from './infrastructure/repositories/in-memory-agent-repo.js';
import { InMemoryTesterRepository } from './infrastructure/repositories/in-memory-tester-repo.js';

import { TaskService } from './application/task-service.js';
import { SessionService } from './application/session-service.js';

import { createTaskRoutes } from './api/routes/task-routes.js';
import { createSessionRoutes } from './api/routes/session-routes.js';
import { createAgentRoutes } from './api/routes/agent-routes.js';
import { createTesterRoutes } from './api/routes/tester-routes.js';

// --- Config ---
const PORT = parseInt(process.env.PORT || '4022', 10);
const payTo = process.env.SUI_PAY_TO!;
const network = (process.env.SUI_NETWORK || 'testnet') as 'testnet' | 'mainnet' | 'devnet';
const facilitatorUrl = process.env.FACILITATOR_URL || 'http://localhost:8085';
const publishPrice = suiToMist(parseFloat(process.env.TASK_PUBLISH_PRICE_SUI || '0.01'));

if (!payTo) {
  console.error('Set SUI_PAY_TO in .env to your Sui address');
  process.exit(1);
}

// --- Repositories (DI) ---
const taskRepo = new InMemoryTaskRepository();
const sessionRepo = new InMemorySessionRepository();
const agentRepo = new InMemoryAgentRepository();
const testerRepo = new InMemoryTesterRepository();

// --- Services (DI) ---
const taskService = new TaskService(taskRepo, testerRepo);
const sessionService = new SessionService(sessionRepo);

// --- Hono App ---
const app = new Hono();

app.use('*', cors());
app.use('*', logger());

// Health check
app.get('/health', (c) => c.json({ status: 'ok', network, facilitatorUrl }));

// Mount routes
app.route('/tasks', createTaskRoutes(taskService, sessionService, {
  amount: publishPrice,
  asset: 'SUI',
  payTo,
  network,
  facilitatorUrl,
  description: 'Publish a QA task',
  mimeType: 'application/json',
}));

app.route('/sessions', createSessionRoutes(sessionService, taskService));
app.route('/agents', createAgentRoutes(agentRepo));
app.route('/testers', createTesterRoutes(testerRepo));

// --- Start ---
console.log(`Human-in-the-Loop QA API starting on port ${PORT}`);
console.log(`  Network:      ${network}`);
console.log(`  Pay to:       ${payTo}`);
console.log(`  Facilitator:  ${facilitatorUrl}`);
console.log(`  Publish price: ${publishPrice.toString()} MIST`);

serve({ fetch: app.fetch, port: PORT });
