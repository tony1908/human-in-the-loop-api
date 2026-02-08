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
