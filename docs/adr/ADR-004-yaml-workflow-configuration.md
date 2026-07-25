<!-- docs/adr/ADR-004-yaml-workflow-configuration.md -->
# ADR-004: YAML Configuration for Workflows over Database-Driven Configuration

## Context

Workflow definitions — which vendor steps execute for each KYC tier, in what order, with what timeouts and retry policies — need to be configurable without code changes. Options: (a) store definitions in a database with an admin UI, or (b) store them as YAML files versioned in Git alongside the code that consumes them.

## Decision

YAML files in `config/workflows/` (`minimum-kyc.yml`, `full-kyc.yml`, `edd.yml`), loaded and validated by `loadWorkflowConfig()`, consumed generically by `WorkflowEngine` — which has zero vendor-specific or tier-specific logic hardcoded anywhere in it.

## Consequences

**Positive:** `workflow-engine.spec.ts`'s full-happy-path tests prove all three tier shapes (sequential-only, parallel-group, manual-step-halting) run through the exact same engine code with no branching by tier name. Config errors are caught at load time with specific, actionable messages (`workflow-config.loader.spec.ts` tests duplicate step orders, missing vendor types on non-manual steps, empty step arrays) rather than surfacing as confusing runtime failures deep in a live customer's verification.

**Negative:** Changing a workflow requires a deployment, not a runtime admin action — acceptable for this project's scope since workflow changes plausibly need compliance review anyway, but a real product might eventually want a database-backed, audited admin UI for this.

## Alternatives Considered

**Hardcoded workflow steps in application code:** Rejected outright per the spec's "Hard-Coded Workflow Steps" anti-pattern (p.37) — the exact failure mode this ADR's decision avoids.