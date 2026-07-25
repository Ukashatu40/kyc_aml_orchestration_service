<!-- docs/adr/ADR-001-hexagonal-architecture.md -->
# ADR-001: Hexagonal Architecture over Layered Architecture

## Context

The KYC orchestration service must integrate with four external vendors, each with different API styles (REST/OAuth, SOAP/mutual-TLS, REST/JWT, REST/HMAC), authentication mechanisms, and data formats. The system must also support multiple storage backends, notification channels, and encryption services. A traditional layered architecture (Controller → Service → Repository) would create tight coupling between business logic and infrastructure concerns, making vendor changes expensive and testing difficult.

## Decision

Hexagonal architecture (ports and adapters) as the primary pattern. The domain layer (`src/domain/`) defines port interfaces (`src/application/ports/`) describing what the system needs without specifying how. Infrastructure adapters (`src/infrastructure/`) implement these ports for specific technologies. The orchestration engine depends only on ports, never on concrete adapters.

## Consequences

**Positive:** Vendor adapters swap by changing `config/vendors/vendors.yml` and one credentials env var — proven directly by `vendor-adapter.factory.spec.ts`'s tests asserting independently configured circuit breakers per vendor and correct adapter instantiation from config alone. Every port has a fully-tested in-memory fake, meaning the entire use-case layer is unit-testable without a database or network — 367 unit tests run in under 10 seconds with zero external dependencies. New vendors require only a new adapter class implementing `KycVendorPort`.

**Negative:** More initial boilerplate — five port interfaces, four adapter classes plus their in-memory test doubles, and a DI token file (`src/api/shared.tokens.ts`, `src/infrastructure/persistence/tokens.ts`) just to wire interfaces into NestJS's class-based DI container. This added real setup cost on Day 1 before any vendor logic existed.

## Alternatives Considered

**Layered architecture:** Simpler initially, but would put vendor-specific branching (`if (vendor === 'digilocker') {...}`) directly in service classes — exactly the "Vendor Logic Leaking into Orchestration" anti-pattern the spec explicitly penalizes (p.37). Rejected.

**Microservices (one per vendor):** Maximum isolation, but extreme operational complexity for a 7-day solo build — four separate deployable services, inter-service auth, network calls where in-process calls suffice. Rejected for scope; noted as a legitimate evolution path if this service's vendor count grows significantly.