// src/infrastructure/persistence/in-memory-document-repository.ts
import { Document } from '../../domain/entities/document.entity';
import { DocumentRepositoryPort } from '../../application/ports/document-repository.port';

/** Test/dev fake. Production adapter is Prisma-backed (built later this Day 4). */
export class InMemoryDocumentRepository implements DocumentRepositoryPort {
  private readonly documents = new Map<string, Document>();

  save(document: Document): Promise<void> {
    this.documents.set(document.documentId, document);
    return Promise.resolve();
  }

  findById(documentId: string): Promise<Document | null> {
    return Promise.resolve(this.documents.get(documentId) ?? null);
  }

  findActiveByCustomer(customerId: string): Promise<Document[]> {
    return Promise.resolve(
      Array.from(this.documents.values()).filter(
        (d) => d.toProps().customerId === customerId && d.isActive,
      ),
    );
  }
}
