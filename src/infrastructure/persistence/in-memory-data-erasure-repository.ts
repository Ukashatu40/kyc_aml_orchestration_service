// src/infrastructure/persistence/in-memory-data-erasure-repository.ts
import {
  DataErasureRepositoryPort,
  DataErasureRequestRecord,
  ErasureStatus,
} from '../../application/ports/data-erasure-repository.port';
import { Page, PageQuery } from '../../application/ports/pagination';

export class InMemoryDataErasureRepository implements DataErasureRepositoryPort {
  private readonly records = new Map<string, DataErasureRequestRecord>();

  save(record: DataErasureRequestRecord): Promise<void> {
    this.records.set(record.requestId, { ...record });
    return Promise.resolve();
  }

  findById(requestId: string): Promise<DataErasureRequestRecord | null> {
    return Promise.resolve(this.records.get(requestId) ?? null);
  }

  list(query: PageQuery & { status?: ErasureStatus }): Promise<Page<DataErasureRequestRecord>> {
    const all = [...this.records.values()]
      .filter((r) => !query.status || r.status === query.status)
      .sort((a, b) => b.requestDate.getTime() - a.requestDate.getTime());
    const start = (query.page - 1) * query.pageSize;
    return Promise.resolve({
      items: all.slice(start, start + query.pageSize),
      page: query.page,
      pageSize: query.pageSize,
      total: all.length,
    });
  }
}
