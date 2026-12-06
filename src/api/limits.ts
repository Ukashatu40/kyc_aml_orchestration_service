// src/api/limits.ts

/** Largest document accepted, in bytes (5 MB). */
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;

/** Base64 expands bytes by 4/3 (plus padding). */
export const MAX_DOCUMENT_BASE64_CHARS = Math.ceil(MAX_DOCUMENT_BYTES / 3) * 4;

/** Fastify body limit: the largest document as base64 plus headroom for the JSON envelope. */
export const HTTP_BODY_LIMIT_BYTES = MAX_DOCUMENT_BASE64_CHARS + 64 * 1024;
