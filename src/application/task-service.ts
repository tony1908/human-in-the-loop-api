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
