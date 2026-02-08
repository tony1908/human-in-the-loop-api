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
