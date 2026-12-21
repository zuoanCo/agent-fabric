import { randomUUID } from 'node:crypto';
import type { Clock, IdGenerator } from '@agent-fabric/control-plane';

export class RandomIdGenerator implements IdGenerator {
  next(prefix: string): string {
    return `${prefix}_${randomUUID().replaceAll('-', '').slice(0, 16)}`;
  }
}

export class SystemClock implements Clock {
  now(): string {
    return new Date().toISOString();
  }
}
