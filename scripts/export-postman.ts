import { readFileSync, writeFileSync, mkdirSync } from 'fs';
// openapi-to-postmanv2 ships no type declarations.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Converter = require('openapi-to-postmanv2') as {
  convert: (
    input: { type: 'json'; data: unknown },
    options: Record<string, unknown>,
    callback: (err: Error | null, result: ConversionResult) => void,
  ) => void;
};

interface ConversionResult {
  result: boolean;
  reason?: string;
  output: Array<{ type: string; data: Record<string, unknown> }>;
}

/**
 * Derives a Postman collection from docs/api/openapi.json (itself generated
 * from the live controllers by `npm run docs:openapi`), so the collection
 * can't drift from the real API. Run `npm run docs:openapi` first.
 * Authentication is wired once at collection level to a {{bearerToken}}
 * variable; mint one with `npm run demo -- token <role>`.
 */
const spec: unknown = JSON.parse(readFileSync('docs/api/openapi.json', 'utf-8'));

Converter.convert(
  { type: 'json', data: spec },
  {
    folderStrategy: 'Tags',
    requestParametersResolution: 'Example',
    exampleParametersResolution: 'Example',
  },
  (err, conversion) => {
    if (err || !conversion.result) {
      console.error('Conversion failed:', err?.message ?? conversion.reason);
      process.exit(1);
    }
    const collection = conversion.output[0].data;
    collection.auth = {
      type: 'bearer',
      bearer: [{ key: 'token', value: '{{bearerToken}}', type: 'string' }],
    };

    const environment = {
      name: 'KYC Orchestration — local',
      values: [
        { key: 'baseUrl', value: 'http://localhost:3000', enabled: true },
        { key: 'bearerToken', value: '', enabled: true, type: 'secret' },
      ],
    };

    mkdirSync('docs/postman', { recursive: true });
    writeFileSync(
      'docs/postman/kyc-aml-orchestration.postman_collection.json',
      JSON.stringify(collection, null, 2) + '\n',
    );
    writeFileSync(
      'docs/postman/local.postman_environment.json',
      JSON.stringify(environment, null, 2) + '\n',
    );
    console.log('Wrote docs/postman/ (collection + local environment)');
  },
);
