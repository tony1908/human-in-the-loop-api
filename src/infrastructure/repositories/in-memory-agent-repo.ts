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
