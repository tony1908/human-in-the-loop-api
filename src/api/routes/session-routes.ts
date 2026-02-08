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
