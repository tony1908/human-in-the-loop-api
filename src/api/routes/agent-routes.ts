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
