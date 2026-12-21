import type { WorkspacePlan } from '@agent-fabric/protocol';

export class PlanStore {
  readonly #plans = new Map<string, WorkspacePlan>();
  readonly #maxEntries: number;

  constructor(maxEntries = 500) {
    this.#maxEntries = maxEntries;
  }

  set(plan: WorkspacePlan): void {
    if (!this.#plans.has(plan.planId) && this.#plans.size >= this.#maxEntries) {
      const oldest = this.#plans.keys().next().value;
      if (oldest) {
        this.#plans.delete(oldest);
      }
    }
    this.#plans.set(plan.planId, plan);
  }

  get(planId: string): WorkspacePlan | undefined {
    return this.#plans.get(planId);
  }

  clear(): void {
    this.#plans.clear();
  }

  get size(): number {
    return this.#plans.size;
  }
}
