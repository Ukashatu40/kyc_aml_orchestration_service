// src/application/use-cases/list-aml-matches.use-case.ts
import { Page, PageQuery } from '../ports/pagination';
import {
  AmlMatchRepositoryPort,
  MatchDisposition,
  StoredAmlMatch,
} from './dispose-aml-alert.use-case';

/** GET /api/v1/aml/matches — the compliance officer's review queue (filter by disposition). */
export class ListAmlMatchesUseCase {
  constructor(private readonly amlMatchRepository: AmlMatchRepositoryPort) {}

  execute(query: PageQuery & { disposition?: MatchDisposition }): Promise<Page<StoredAmlMatch>> {
    return this.amlMatchRepository.listMatches(query);
  }
}
