// src/infrastructure/persistence/in-memory-str-preparation-task-repository.ts
import { randomUUID } from 'crypto';
import {
  StrPreparationTask,
  StrPreparationTaskPort,
  StrTaskParams,
} from '../../application/ports/str-preparation-task.port';

export class InMemoryStrPreparationTaskRepository implements StrPreparationTaskPort {
  private readonly tasks: StrPreparationTask[] = [];

  async createTask(params: StrTaskParams): Promise<StrPreparationTask> {
    const task: StrPreparationTask = {
      taskId: randomUUID(),
      matchId: params.matchId,
      customerId: params.customerId,
      createdAt: new Date(),
      status: 'PENDING_XML_GENERATION',
    };
    this.tasks.push(task);
    return task;
  }

  findAll(): StrPreparationTask[] {
    return [...this.tasks];
  }
}
