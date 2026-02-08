# Human-in-the-Loop QA API Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a Hono/TypeScript API where AI agents publish QA tasks (paying SUI via x402) and humans pick them up, test apps via Chrome extension events, and get paid via x402 on completion.

**Architecture:** Clean architecture with domain types (sum types for task states), application services with DI, repository pattern (in-memory, swappable), and Hono routes. x402-sui SDK middleware adapted from Express to Hono for payment gating. Two x402 flows: agent pays to publish, backend pays tester on completion.

**Tech Stack:** Hono, TypeScript, x402-sui (local), @mysten/sui, vitest for tests

---

### Task 1: Project Setup

**Files:**
- Modify: `package.json`
- Create: `tsconfig.json`
- Create: `.env.example`
- Create: `.gitignore`

**Step 1: Update package.json**

```json
{
  "name": "human-in-the-loop-api",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc",
    "start": "node dist/index.js",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "hono": "^4.0.0",
    "@hono/node-server": "^1.8.0",
    "x402-sui": "file:../x402-sui",
    "@mysten/sui": "^1.0.0",
    "axios": "^1.6.0",
    "dotenv": "^16.3.0",
    "nanoid": "^5.0.0"
  },
  "devDependencies": {
    "typescript": "^5.3.0",
    "@types/node": "^20.0.0",
    "tsx": "^4.0.0",
    "vitest": "^3.0.0"
  }
}
```

**Step 2: Create tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ES2022"],
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "outDir": "./dist",
    "rootDir": "./src",
    "declaration": true
  },
  "include": ["src/**/*.ts"],
  "exclude": ["node_modules", "dist"]
}
```

**Step 3: Create .env.example**

```
SUI_PAY_TO=0x_YOUR_SUI_ADDRESS
SUI_PRIVATE_KEY=suiprivkey1q_YOUR_PRIVATE_KEY
SUI_NETWORK=testnet
FACILITATOR_URL=http://localhost:8085
PORT=4022
TASK_PUBLISH_PRICE_SUI=0.01
```

**Step 4: Create .gitignore**

```
node_modules/
dist/
.env
```

**Step 5: Install dependencies**

Run: `npm install`
Expected: Dependencies installed successfully

**Step 6: Commit**

```bash
git init && git add -A && git commit -m "chore: project setup with hono, typescript, x402-sui"
```

---

### Task 2: Domain Types

**Files:**
- Create: `src/domain/types.ts`

**Step 1: Write domain types**

This is the core — all domain types using sum types to make illegal states unrepresentable.

```typescript
// === Value Objects ===

export type TaskId = string;
export type SessionId = string;
export type AgentAddress = string;
export type TesterAddress = string;
export type Timestamp = number;

export type SessionEventType = 'click' | 'navigation' | 'input' | 'note' | 'screenshot' | 'error';

export interface SessionEvent {
  readonly type: SessionEventType;
  readonly timestamp: Timestamp;
  readonly data: {
    readonly selector?: string;
    readonly url?: string;
    readonly value?: string;
    readonly description?: string;
    readonly coordinates?: { x: number; y: number };
  };
}

export interface TaskPayment {
  readonly amount: string;       // in MIST
  readonly asset: string;        // coin type
  readonly network: string;      // CAIP-2
  readonly txDigest?: string;    // filled after settlement
}

// === QaTask Aggregate (Sum Type for States) ===

interface TaskBase {
  readonly id: TaskId;
  readonly agentAddress: AgentAddress;
  readonly title: string;
  readonly description: string;
  readonly url: string;
  readonly requirements: string;
  readonly publishPayment: TaskPayment;
  readonly rewardAmount: string;  // MIST to pay tester
  readonly createdAt: Timestamp;
}

export interface OpenTask extends TaskBase {
  readonly status: 'open';
}

export interface AssignedTask extends TaskBase {
  readonly status: 'assigned';
  readonly testerAddress: TesterAddress;
  readonly assignedAt: Timestamp;
}

export interface SubmittedTask extends TaskBase {
  readonly status: 'submitted';
  readonly testerAddress: TesterAddress;
  readonly assignedAt: Timestamp;
  readonly sessionId: SessionId;
  readonly submittedAt: Timestamp;
}

export interface CompletedTask extends TaskBase {
  readonly status: 'completed';
  readonly testerAddress: TesterAddress;
  readonly assignedAt: Timestamp;
  readonly sessionId: SessionId;
  readonly submittedAt: Timestamp;
  readonly completedAt: Timestamp;
  readonly rewardTxDigest: string;
}

export interface RejectedTask extends TaskBase {
  readonly status: 'rejected';
  readonly testerAddress: TesterAddress;
  readonly assignedAt: Timestamp;
  readonly sessionId: SessionId;
  readonly submittedAt: Timestamp;
  readonly rejectedAt: Timestamp;
  readonly rejectionReason: string;
}

export type QaTask = OpenTask | AssignedTask | SubmittedTask | CompletedTask | RejectedTask;
export type QaTaskStatus = QaTask['status'];

// === TestSession ===

export interface ActiveSession {
  readonly id: SessionId;
  readonly taskId: TaskId;
  readonly testerAddress: TesterAddress;
  readonly status: 'active';
  readonly events: readonly SessionEvent[];
  readonly startedAt: Timestamp;
}

export interface SubmittedSession {
  readonly id: SessionId;
  readonly taskId: TaskId;
  readonly testerAddress: TesterAddress;
  readonly status: 'submitted';
  readonly events: readonly SessionEvent[];
  readonly startedAt: Timestamp;
  readonly submittedAt: Timestamp;
  readonly report: string;
}

export type TestSession = ActiveSession | SubmittedSession;

// === Agent & Tester ===

export interface Agent {
  readonly address: AgentAddress;
  readonly name: string;
  readonly registeredAt: Timestamp;
}

export interface Tester {
  readonly address: TesterAddress;
  readonly name: string;
  readonly paymentEndpoint?: string;  // x402 endpoint for receiving payment
  readonly registeredAt: Timestamp;
}
```

**Step 2: Commit**

```bash
git add src/domain/types.ts && git commit -m "feat: domain types with sum types for task and session states"
```

---

### Task 3: Repository Interfaces & In-Memory Implementations

**Files:**
- Create: `src/infrastructure/repositories/interfaces.ts`
- Create: `src/infrastructure/repositories/in-memory-task-repo.ts`
- Create: `src/infrastructure/repositories/in-memory-session-repo.ts`
- Create: `src/infrastructure/repositories/in-memory-agent-repo.ts`
- Create: `src/infrastructure/repositories/in-memory-tester-repo.ts`

**Step 1: Write repository interfaces**

```typescript
// src/infrastructure/repositories/interfaces.ts
import {
  QaTask, TaskId, QaTaskStatus,
  TestSession, SessionId,
  Agent, AgentAddress,
  Tester, TesterAddress,
} from '../../domain/types.js';

export interface TaskRepository {
  save(task: QaTask): Promise<void>;
  findById(id: TaskId): Promise<QaTask | null>;
  findByStatus(status: QaTaskStatus): Promise<QaTask[]>;
  findByAgent(agentAddress: AgentAddress): Promise<QaTask[]>;
  findByTester(testerAddress: TesterAddress): Promise<QaTask[]>;
  findAll(): Promise<QaTask[]>;
}

export interface SessionRepository {
  save(session: TestSession): Promise<void>;
  findById(id: SessionId): Promise<TestSession | null>;
  findByTaskId(taskId: TaskId): Promise<TestSession[]>;
}

export interface AgentRepository {
  save(agent: Agent): Promise<void>;
  findByAddress(address: AgentAddress): Promise<Agent | null>;
}

export interface TesterRepository {
  save(tester: Tester): Promise<void>;
  findByAddress(address: TesterAddress): Promise<Tester | null>;
}
```

**Step 2: Write in-memory task repository**

```typescript
// src/infrastructure/repositories/in-memory-task-repo.ts
import { QaTask, TaskId, QaTaskStatus, AgentAddress, TesterAddress } from '../../domain/types.js';
import { TaskRepository } from './interfaces.js';

export class InMemoryTaskRepository implements TaskRepository {
  private tasks = new Map<TaskId, QaTask>();

  async save(task: QaTask): Promise<void> {
    this.tasks.set(task.id, task);
  }

  async findById(id: TaskId): Promise<QaTask | null> {
    return this.tasks.get(id) ?? null;
  }

  async findByStatus(status: QaTaskStatus): Promise<QaTask[]> {
    return [...this.tasks.values()].filter(t => t.status === status);
  }

  async findByAgent(agentAddress: AgentAddress): Promise<QaTask[]> {
    return [...this.tasks.values()].filter(t => t.agentAddress === agentAddress);
  }

  async findByTester(testerAddress: TesterAddress): Promise<QaTask[]> {
    return [...this.tasks.values()].filter(
      t => (t.status !== 'open') && t.testerAddress === testerAddress
    );
  }

  async findAll(): Promise<QaTask[]> {
    return [...this.tasks.values()];
  }
}
```

**Step 3: Write in-memory session repository**

```typescript
// src/infrastructure/repositories/in-memory-session-repo.ts
import { TestSession, SessionId, TaskId } from '../../domain/types.js';
import { SessionRepository } from './interfaces.js';

export class InMemorySessionRepository implements SessionRepository {
  private sessions = new Map<SessionId, TestSession>();

  async save(session: TestSession): Promise<void> {
    this.sessions.set(session.id, session);
  }

  async findById(id: SessionId): Promise<TestSession | null> {
    return this.sessions.get(id) ?? null;
  }

  async findByTaskId(taskId: TaskId): Promise<TestSession[]> {
    return [...this.sessions.values()].filter(s => s.taskId === taskId);
  }
}
```

**Step 4: Write in-memory agent repository**

```typescript
// src/infrastructure/repositories/in-memory-agent-repo.ts
import { Agent, AgentAddress } from '../../domain/types.js';
import { AgentRepository } from './interfaces.js';

export class InMemoryAgentRepository implements AgentRepository {
  private agents = new Map<AgentAddress, Agent>();

  async save(agent: Agent): Promise<void> {
    this.agents.set(agent.address, agent);
  }

  async findByAddress(address: AgentAddress): Promise<Agent | null> {
    return this.agents.get(address) ?? null;
  }
}
```

**Step 5: Write in-memory tester repository**

```typescript
// src/infrastructure/repositories/in-memory-tester-repo.ts
import { Tester, TesterAddress } from '../../domain/types.js';
import { TesterRepository } from './interfaces.js';

export class InMemoryTesterRepository implements TesterRepository {
  private testers = new Map<TesterAddress, Tester>();

  async save(tester: Tester): Promise<void> {
    this.testers.set(tester.address, tester);
  }

  async findByAddress(address: TesterAddress): Promise<Tester | null> {
    return this.testers.get(address) ?? null;
  }
}
```

**Step 6: Commit**

```bash
git add src/infrastructure/ && git commit -m "feat: repository interfaces and in-memory implementations"
```

---

### Task 4: Application Services

**Files:**
- Create: `src/application/task-service.ts`
- Create: `src/application/session-service.ts`

**Step 1: Write task service**

```typescript
// src/application/task-service.ts
import { nanoid } from 'nanoid';
import {
  QaTask, OpenTask, AssignedTask, SubmittedTask, CompletedTask, RejectedTask,
  TaskId, AgentAddress, TesterAddress, TaskPayment,
} from '../domain/types.js';
import { TaskRepository, TesterRepository } from '../infrastructure/repositories/interfaces.js';

export class TaskService {
  constructor(
    private readonly taskRepo: TaskRepository,
    private readonly testerRepo: TesterRepository,
  ) {}

  async publishTask(params: {
    agentAddress: AgentAddress;
    title: string;
    description: string;
    url: string;
    requirements: string;
    rewardAmount: string;
    publishPayment: TaskPayment;
  }): Promise<OpenTask> {
    const task: OpenTask = {
      id: nanoid(),
      status: 'open',
      agentAddress: params.agentAddress,
      title: params.title,
      description: params.description,
      url: params.url,
      requirements: params.requirements,
      rewardAmount: params.rewardAmount,
      publishPayment: params.publishPayment,
      createdAt: Date.now(),
    };
    await this.taskRepo.save(task);
    return task;
  }

  async assignTask(taskId: TaskId, testerAddress: TesterAddress): Promise<AssignedTask> {
    const task = await this.taskRepo.findById(taskId);
    if (!task) throw new Error('Task not found');
    if (task.status !== 'open') throw new Error(`Cannot assign task in status: ${task.status}`);

    const tester = await this.testerRepo.findByAddress(testerAddress);
    if (!tester) throw new Error('Tester not registered');

    const assigned: AssignedTask = {
      ...task,
      status: 'assigned',
      testerAddress,
      assignedAt: Date.now(),
    };
    await this.taskRepo.save(assigned);
    return assigned;
  }

  async abandonTask(taskId: TaskId, testerAddress: TesterAddress): Promise<OpenTask> {
    const task = await this.taskRepo.findById(taskId);
    if (!task) throw new Error('Task not found');
    if (task.status !== 'assigned') throw new Error(`Cannot abandon task in status: ${task.status}`);
    if (task.testerAddress !== testerAddress) throw new Error('Not assigned to this tester');

    const open: OpenTask = {
      id: task.id,
      status: 'open',
      agentAddress: task.agentAddress,
      title: task.title,
      description: task.description,
      url: task.url,
      requirements: task.requirements,
      rewardAmount: task.rewardAmount,
      publishPayment: task.publishPayment,
      createdAt: task.createdAt,
    };
    await this.taskRepo.save(open);
    return open;
  }

  async markSubmitted(taskId: TaskId, sessionId: string): Promise<SubmittedTask> {
    const task = await this.taskRepo.findById(taskId);
    if (!task) throw new Error('Task not found');
    if (task.status !== 'assigned') throw new Error(`Cannot submit task in status: ${task.status}`);

    const submitted: SubmittedTask = {
      ...task,
      status: 'submitted',
      sessionId,
      submittedAt: Date.now(),
    };
    await this.taskRepo.save(submitted);
    return submitted;
  }

  async completeTask(taskId: TaskId, agentAddress: AgentAddress, rewardTxDigest: string): Promise<CompletedTask> {
    const task = await this.taskRepo.findById(taskId);
    if (!task) throw new Error('Task not found');
    if (task.status !== 'submitted') throw new Error(`Cannot complete task in status: ${task.status}`);
    if (task.agentAddress !== agentAddress) throw new Error('Not the task owner');

    const completed: CompletedTask = {
      ...task,
      status: 'completed',
      completedAt: Date.now(),
      rewardTxDigest,
    };
    await this.taskRepo.save(completed);
    return completed;
  }

  async rejectTask(taskId: TaskId, agentAddress: AgentAddress, reason: string): Promise<RejectedTask> {
    const task = await this.taskRepo.findById(taskId);
    if (!task) throw new Error('Task not found');
    if (task.status !== 'submitted') throw new Error(`Cannot reject task in status: ${task.status}`);
    if (task.agentAddress !== agentAddress) throw new Error('Not the task owner');

    const rejected: RejectedTask = {
      ...task,
      status: 'rejected',
      rejectedAt: Date.now(),
      rejectionReason: reason,
    };
    await this.taskRepo.save(rejected);
    return rejected;
  }

  async getTask(taskId: TaskId): Promise<QaTask | null> {
    return this.taskRepo.findById(taskId);
  }

  async listOpenTasks(): Promise<QaTask[]> {
    return this.taskRepo.findByStatus('open');
  }

  async listAllTasks(): Promise<QaTask[]> {
    return this.taskRepo.findAll();
  }
}
```

**Step 2: Write session service**

```typescript
// src/application/session-service.ts
import { nanoid } from 'nanoid';
import {
  ActiveSession, SubmittedSession, TestSession,
  SessionId, TaskId, TesterAddress, SessionEvent,
} from '../domain/types.js';
import { SessionRepository } from '../infrastructure/repositories/interfaces.js';

export class SessionService {
  constructor(private readonly sessionRepo: SessionRepository) {}

  async createSession(taskId: TaskId, testerAddress: TesterAddress): Promise<ActiveSession> {
    const session: ActiveSession = {
      id: nanoid(),
      taskId,
      testerAddress,
      status: 'active',
      events: [],
      startedAt: Date.now(),
    };
    await this.sessionRepo.save(session);
    return session;
  }

  async addEvents(sessionId: SessionId, events: SessionEvent[]): Promise<ActiveSession> {
    const session = await this.sessionRepo.findById(sessionId);
    if (!session) throw new Error('Session not found');
    if (session.status !== 'active') throw new Error('Session is not active');

    const updated: ActiveSession = {
      ...session,
      events: [...session.events, ...events],
    };
    await this.sessionRepo.save(updated);
    return updated;
  }

  async submitSession(sessionId: SessionId, report: string): Promise<SubmittedSession> {
    const session = await this.sessionRepo.findById(sessionId);
    if (!session) throw new Error('Session not found');
    if (session.status !== 'active') throw new Error('Session is not active');

    const submitted: SubmittedSession = {
      ...session,
      status: 'submitted',
      submittedAt: Date.now(),
      report,
    };
    await this.sessionRepo.save(submitted);
    return submitted;
  }

  async getSession(sessionId: SessionId): Promise<TestSession | null> {
    return this.sessionRepo.findById(sessionId);
  }

  async getSessionsByTask(taskId: TaskId): Promise<TestSession[]> {
    return this.sessionRepo.findByTaskId(taskId);
  }
}
```

**Step 3: Commit**

```bash
git add src/application/ && git commit -m "feat: task and session application services with state transitions"
```

---

### Task 5: x402 Hono Middleware

**Files:**
- Create: `src/api/middleware/x402-middleware.ts`

The x402-sui SDK has Express middleware. We need to adapt the core logic for Hono. We'll use the `X402PaymentVerifier` directly (it's framework-agnostic) and build a Hono middleware around it.

**Step 1: Write Hono x402 middleware**

```typescript
// src/api/middleware/x402-middleware.ts
import { Context, Next } from 'hono';
import {
  X402PaymentVerifier,
  X402_HEADERS,
  X402_ERROR_CODES,
  suiToMist,
  normalizeAsset,
  networkToCAIP2,
} from 'x402-sui';
import type {
  NetworkV2,
  NetworkType,
  PaymentRequirementsV2,
  PaymentRequiredV2,
  PaymentPayloadV2,
  SettlementResponseV2,
} from 'x402-sui';

export interface HonoPaymentConfig {
  scheme?: string;
  network: NetworkV2 | NetworkType;
  amount: string | bigint;
  asset?: string;
  payTo: string;
  maxTimeoutSeconds?: number;
  facilitatorUrl?: string;
  description?: string;
  mimeType?: string;
}

function resolveNetwork(network: NetworkV2 | NetworkType): NetworkV2 {
  if (network.includes(':')) return network as NetworkV2;
  return networkToCAIP2(network as NetworkType);
}

function getNetworkType(network: NetworkV2 | NetworkType): NetworkType {
  if (network.includes(':')) return network.split(':')[1] as NetworkType;
  return network as NetworkType;
}

export function x402PaymentMiddleware(config: HonoPaymentConfig) {
  const facilitatorUrl = config.facilitatorUrl || 'http://localhost:8085';
  const verifier = new X402PaymentVerifier(facilitatorUrl);
  const network = resolveNetwork(config.network);
  const netType = getNetworkType(config.network);
  const asset = normalizeAsset(config.asset || 'SUI', netType);

  return async (c: Context, next: Next) => {
    const paymentSignatureHeader = c.req.header(X402_HEADERS.PAYMENT_SIGNATURE);

    if (!paymentSignatureHeader) {
      const paymentRequirements: PaymentRequirementsV2 = {
        scheme: config.scheme || 'exact',
        network,
        amount: config.amount.toString(),
        asset,
        payTo: config.payTo,
        maxTimeoutSeconds: config.maxTimeoutSeconds || 300,
      };

      const paymentRequired: PaymentRequiredV2 = {
        x402Version: 2,
        resource: {
          url: c.req.url,
          description: config.description,
          mimeType: config.mimeType,
        },
        accepts: [paymentRequirements],
      };

      const headerValue = Buffer.from(JSON.stringify(paymentRequired)).toString('base64');
      c.header(X402_HEADERS.PAYMENT_REQUIRED, headerValue);
      return c.json(paymentRequired, 402);
    }

    // Decode payment payload
    let paymentPayload: PaymentPayloadV2;
    try {
      const decoded = Buffer.from(paymentSignatureHeader, 'base64').toString('utf-8');
      paymentPayload = JSON.parse(decoded);
    } catch {
      return c.json({ error: X402_ERROR_CODES.INVALID_PAYLOAD, message: 'Invalid payment-signature header' }, 400);
    }

    if (paymentPayload.x402Version !== 2) {
      return c.json({ error: X402_ERROR_CODES.INVALID_X402_VERSION, message: 'Only x402 v2 supported' }, 400);
    }

    const paymentRequirements: PaymentRequirementsV2 = {
      scheme: config.scheme || 'exact',
      network,
      amount: config.amount.toString(),
      asset,
      payTo: config.payTo,
      maxTimeoutSeconds: config.maxTimeoutSeconds || 300,
    };

    const settlementResult = await verifier.settle(paymentPayload, { paymentRequirements });

    if (!settlementResult.success) {
      return c.json({
        error: settlementResult.errorReason || X402_ERROR_CODES.UNEXPECTED_SETTLE_ERROR,
        payer: settlementResult.payer,
      }, 402);
    }

    // Attach payment info to context
    c.set('payment', settlementResult);

    const paymentResponse = {
      success: settlementResult.success,
      payer: settlementResult.payer,
      transaction: settlementResult.transaction,
      network: settlementResult.network,
    };
    c.header(X402_HEADERS.PAYMENT_RESPONSE, Buffer.from(JSON.stringify(paymentResponse)).toString('base64'));

    await next();
  };
}

export function getPayment(c: Context): SettlementResponseV2 | undefined {
  return c.get('payment');
}
```

**Step 2: Commit**

```bash
git add src/api/middleware/ && git commit -m "feat: x402 payment middleware adapted for Hono"
```

---

### Task 6: API Routes

**Files:**
- Create: `src/api/routes/task-routes.ts`
- Create: `src/api/routes/session-routes.ts`
- Create: `src/api/routes/agent-routes.ts`
- Create: `src/api/routes/tester-routes.ts`

**Step 1: Write task routes**

```typescript
// src/api/routes/task-routes.ts
import { Hono } from 'hono';
import { TaskService } from '../../application/task-service.js';
import { SessionService } from '../../application/session-service.js';
import { x402PaymentMiddleware, getPayment } from '../middleware/x402-middleware.js';
import type { HonoPaymentConfig } from '../middleware/x402-middleware.js';

export function createTaskRoutes(
  taskService: TaskService,
  sessionService: SessionService,
  paymentConfig: HonoPaymentConfig,
) {
  const app = new Hono();

  // POST /tasks - Publish a QA task (x402 gated)
  app.post('/', x402PaymentMiddleware(paymentConfig), async (c) => {
    const payment = getPayment(c);
    const body = await c.req.json();

    const task = await taskService.publishTask({
      agentAddress: payment!.payer!,
      title: body.title,
      description: body.description,
      url: body.url,
      requirements: body.requirements || '',
      rewardAmount: body.rewardAmount,
      publishPayment: {
        amount: paymentConfig.amount.toString(),
        asset: paymentConfig.asset || 'SUI',
        network: paymentConfig.network.toString(),
        txDigest: payment!.transaction,
      },
    });

    return c.json(task, 201);
  });

  // GET /tasks - List open tasks
  app.get('/', async (c) => {
    const status = c.req.query('status');
    const tasks = status ? await taskService.listAllTasks() : await taskService.listOpenTasks();
    const filtered = status ? tasks.filter(t => t.status === status) : tasks;
    return c.json(filtered);
  });

  // GET /tasks/:id - Get task details
  app.get('/:id', async (c) => {
    const task = await taskService.getTask(c.req.param('id'));
    if (!task) return c.json({ error: 'Task not found' }, 404);
    return c.json(task);
  });

  // POST /tasks/:id/assign - Tester picks up a task
  app.post('/:id/assign', async (c) => {
    const body = await c.req.json();
    try {
      const task = await taskService.assignTask(c.req.param('id'), body.testerAddress);
      return c.json(task);
    } catch (e: any) {
      return c.json({ error: e.message }, 400);
    }
  });

  // POST /tasks/:id/abandon - Tester abandons task
  app.post('/:id/abandon', async (c) => {
    const body = await c.req.json();
    try {
      const task = await taskService.abandonTask(c.req.param('id'), body.testerAddress);
      return c.json(task);
    } catch (e: any) {
      return c.json({ error: e.message }, 400);
    }
  });

  // POST /tasks/:id/sessions - Create a test session
  app.post('/:id/sessions', async (c) => {
    const body = await c.req.json();
    const task = await taskService.getTask(c.req.param('id'));
    if (!task) return c.json({ error: 'Task not found' }, 404);
    if (task.status !== 'assigned') return c.json({ error: 'Task is not assigned' }, 400);
    if (task.testerAddress !== body.testerAddress) return c.json({ error: 'Not assigned to this tester' }, 403);

    const session = await sessionService.createSession(task.id, body.testerAddress);
    return c.json(session, 201);
  });

  // POST /tasks/:id/complete - Agent accepts results
  app.post('/:id/complete', async (c) => {
    const body = await c.req.json();
    try {
      // In a real implementation, this would trigger x402 payment to tester
      // For now, accept a txDigest from the agent confirming they paid
      const task = await taskService.completeTask(
        c.req.param('id'),
        body.agentAddress,
        body.rewardTxDigest || 'pending',
      );
      return c.json(task);
    } catch (e: any) {
      return c.json({ error: e.message }, 400);
    }
  });

  // POST /tasks/:id/reject - Agent rejects results
  app.post('/:id/reject', async (c) => {
    const body = await c.req.json();
    try {
      const task = await taskService.rejectTask(
        c.req.param('id'),
        body.agentAddress,
        body.reason || 'No reason provided',
      );
      return c.json(task);
    } catch (e: any) {
      return c.json({ error: e.message }, 400);
    }
  });

  return app;
}
```

**Step 2: Write session routes**

```typescript
// src/api/routes/session-routes.ts
import { Hono } from 'hono';
import { SessionService } from '../../application/session-service.js';
import { TaskService } from '../../application/task-service.js';

export function createSessionRoutes(
  sessionService: SessionService,
  taskService: TaskService,
) {
  const app = new Hono();

  // POST /sessions/:id/events - Chrome extension sends events (batch)
  app.post('/:id/events', async (c) => {
    const body = await c.req.json();
    try {
      const session = await sessionService.addEvents(c.req.param('id'), body.events);
      return c.json({ eventCount: session.events.length });
    } catch (e: any) {
      return c.json({ error: e.message }, 400);
    }
  });

  // POST /sessions/:id/submit - Submit final report
  app.post('/:id/submit', async (c) => {
    const body = await c.req.json();
    try {
      const session = await sessionService.submitSession(c.req.param('id'), body.report);
      // Also transition the task to submitted
      await taskService.markSubmitted(session.taskId, session.id);
      return c.json(session);
    } catch (e: any) {
      return c.json({ error: e.message }, 400);
    }
  });

  // GET /sessions/:id - Get session details
  app.get('/:id', async (c) => {
    const session = await sessionService.getSession(c.req.param('id'));
    if (!session) return c.json({ error: 'Session not found' }, 404);
    return c.json(session);
  });

  return app;
}
```

**Step 3: Write agent routes**

```typescript
// src/api/routes/agent-routes.ts
import { Hono } from 'hono';
import { AgentRepository } from '../../infrastructure/repositories/interfaces.js';

export function createAgentRoutes(agentRepo: AgentRepository) {
  const app = new Hono();

  // POST /agents - Register agent
  app.post('/', async (c) => {
    const body = await c.req.json();
    const agent = {
      address: body.address,
      name: body.name,
      registeredAt: Date.now(),
    };
    await agentRepo.save(agent);
    return c.json(agent, 201);
  });

  // GET /agents/:address - Get agent profile
  app.get('/:address', async (c) => {
    const agent = await agentRepo.findByAddress(c.req.param('address'));
    if (!agent) return c.json({ error: 'Agent not found' }, 404);
    return c.json(agent);
  });

  return app;
}
```

**Step 4: Write tester routes**

```typescript
// src/api/routes/tester-routes.ts
import { Hono } from 'hono';
import { TesterRepository } from '../../infrastructure/repositories/interfaces.js';

export function createTesterRoutes(testerRepo: TesterRepository) {
  const app = new Hono();

  // POST /testers - Register tester
  app.post('/', async (c) => {
    const body = await c.req.json();
    const tester = {
      address: body.address,
      name: body.name,
      paymentEndpoint: body.paymentEndpoint,
      registeredAt: Date.now(),
    };
    await testerRepo.save(tester);
    return c.json(tester, 201);
  });

  // GET /testers/:address - Get tester profile
  app.get('/:address', async (c) => {
    const tester = await testerRepo.findByAddress(c.req.param('address'));
    if (!tester) return c.json({ error: 'Tester not found' }, 404);
    return c.json(tester);
  });

  return app;
}
```

**Step 5: Commit**

```bash
git add src/api/routes/ && git commit -m "feat: API routes for tasks, sessions, agents, and testers"
```

---

### Task 7: Entry Point & DI Wiring

**Files:**
- Create: `src/index.ts`

**Step 1: Write entry point with DI wiring**

```typescript
// src/index.ts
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
```

**Step 2: Commit**

```bash
git add src/index.ts && git commit -m "feat: entry point with DI wiring and Hono server"
```

---

### Task 8: Tests

**Files:**
- Create: `src/__tests__/task-service.test.ts`
- Create: `src/__tests__/session-service.test.ts`
- Create: `vitest.config.ts`

**Step 1: Create vitest config**

```typescript
// vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
  },
});
```

**Step 2: Write task service tests**

```typescript
// src/__tests__/task-service.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { TaskService } from '../application/task-service.js';
import { InMemoryTaskRepository } from '../infrastructure/repositories/in-memory-task-repo.js';
import { InMemoryTesterRepository } from '../infrastructure/repositories/in-memory-tester-repo.js';

describe('TaskService', () => {
  let taskService: TaskService;
  let testerRepo: InMemoryTesterRepository;

  beforeEach(() => {
    const taskRepo = new InMemoryTaskRepository();
    testerRepo = new InMemoryTesterRepository();
    taskService = new TaskService(taskRepo, testerRepo);
  });

  const publishParams = {
    agentAddress: '0xagent123',
    title: 'Test login flow',
    description: 'Test the login page works',
    url: 'https://example.com',
    requirements: 'Test login with valid credentials',
    rewardAmount: '10000000',
    publishPayment: {
      amount: '10000000',
      asset: '0x2::sui::SUI',
      network: 'sui:testnet',
      txDigest: 'tx123',
    },
  };

  it('should publish a task in open status', async () => {
    const task = await taskService.publishTask(publishParams);
    expect(task.status).toBe('open');
    expect(task.title).toBe('Test login flow');
    expect(task.id).toBeTruthy();
  });

  it('should assign a task to a registered tester', async () => {
    await testerRepo.save({ address: '0xtester1', name: 'Alice', registeredAt: Date.now() });
    const task = await taskService.publishTask(publishParams);
    const assigned = await taskService.assignTask(task.id, '0xtester1');
    expect(assigned.status).toBe('assigned');
    expect(assigned.testerAddress).toBe('0xtester1');
  });

  it('should reject assigning a non-open task', async () => {
    await testerRepo.save({ address: '0xtester1', name: 'Alice', registeredAt: Date.now() });
    const task = await taskService.publishTask(publishParams);
    await taskService.assignTask(task.id, '0xtester1');
    await expect(taskService.assignTask(task.id, '0xtester1')).rejects.toThrow('Cannot assign');
  });

  it('should abandon a task back to open', async () => {
    await testerRepo.save({ address: '0xtester1', name: 'Alice', registeredAt: Date.now() });
    const task = await taskService.publishTask(publishParams);
    await taskService.assignTask(task.id, '0xtester1');
    const open = await taskService.abandonTask(task.id, '0xtester1');
    expect(open.status).toBe('open');
  });

  it('should complete a submitted task', async () => {
    await testerRepo.save({ address: '0xtester1', name: 'Alice', registeredAt: Date.now() });
    const task = await taskService.publishTask(publishParams);
    await taskService.assignTask(task.id, '0xtester1');
    await taskService.markSubmitted(task.id, 'session1');
    const completed = await taskService.completeTask(task.id, '0xagent123', 'rewardtx1');
    expect(completed.status).toBe('completed');
    expect(completed.rewardTxDigest).toBe('rewardtx1');
  });

  it('should reject a submitted task', async () => {
    await testerRepo.save({ address: '0xtester1', name: 'Alice', registeredAt: Date.now() });
    const task = await taskService.publishTask(publishParams);
    await taskService.assignTask(task.id, '0xtester1');
    await taskService.markSubmitted(task.id, 'session1');
    const rejected = await taskService.rejectTask(task.id, '0xagent123', 'Incomplete testing');
    expect(rejected.status).toBe('rejected');
    expect(rejected.rejectionReason).toBe('Incomplete testing');
  });

  it('should not let a non-owner complete a task', async () => {
    await testerRepo.save({ address: '0xtester1', name: 'Alice', registeredAt: Date.now() });
    const task = await taskService.publishTask(publishParams);
    await taskService.assignTask(task.id, '0xtester1');
    await taskService.markSubmitted(task.id, 'session1');
    await expect(taskService.completeTask(task.id, '0xother', 'tx')).rejects.toThrow('Not the task owner');
  });
});
```

**Step 3: Write session service tests**

```typescript
// src/__tests__/session-service.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { SessionService } from '../application/session-service.js';
import { InMemorySessionRepository } from '../infrastructure/repositories/in-memory-session-repo.js';

describe('SessionService', () => {
  let sessionService: SessionService;

  beforeEach(() => {
    sessionService = new SessionService(new InMemorySessionRepository());
  });

  it('should create an active session', async () => {
    const session = await sessionService.createSession('task1', '0xtester1');
    expect(session.status).toBe('active');
    expect(session.events).toHaveLength(0);
  });

  it('should add events to a session', async () => {
    const session = await sessionService.createSession('task1', '0xtester1');
    const updated = await sessionService.addEvents(session.id, [
      { type: 'click', timestamp: Date.now(), data: { selector: '#login-btn' } },
      { type: 'navigation', timestamp: Date.now(), data: { url: '/dashboard' } },
    ]);
    expect(updated.events).toHaveLength(2);
  });

  it('should submit a session with a report', async () => {
    const session = await sessionService.createSession('task1', '0xtester1');
    await sessionService.addEvents(session.id, [
      { type: 'click', timestamp: Date.now(), data: { selector: '#login-btn' } },
    ]);
    const submitted = await sessionService.submitSession(session.id, 'Login works fine');
    expect(submitted.status).toBe('submitted');
    expect(submitted.report).toBe('Login works fine');
  });

  it('should not add events to a submitted session', async () => {
    const session = await sessionService.createSession('task1', '0xtester1');
    await sessionService.submitSession(session.id, 'Done');
    await expect(
      sessionService.addEvents(session.id, [{ type: 'click', timestamp: Date.now(), data: {} }])
    ).rejects.toThrow('not active');
  });
});
```

**Step 4: Run tests**

Run: `npx vitest run`
Expected: All tests pass

**Step 5: Commit**

```bash
git add vitest.config.ts src/__tests__/ && git commit -m "test: task and session service unit tests"
```

---

### Task 9: Verify It Runs

**Step 1: Create .env from example**

```bash
cp .env.example .env
# Edit .env with actual values
```

**Step 2: Run the dev server**

Run: `npm run dev`
Expected: Server starts on port 4022, logs config

**Step 3: Test health endpoint**

Run: `curl http://localhost:4022/health`
Expected: `{"status":"ok","network":"testnet",...}`

**Step 4: Test task listing (empty)**

Run: `curl http://localhost:4022/tasks`
Expected: `[]`

**Step 5: Test tester registration**

Run: `curl -X POST http://localhost:4022/testers -H 'Content-Type: application/json' -d '{"address":"0xtester1","name":"Alice"}'`
Expected: `{"address":"0xtester1","name":"Alice",...}`

**Step 6: Final commit**

```bash
git add -A && git commit -m "chore: ready for demo"
```
