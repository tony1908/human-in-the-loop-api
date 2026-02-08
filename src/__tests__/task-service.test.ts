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
