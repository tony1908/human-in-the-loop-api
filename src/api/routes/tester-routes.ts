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
