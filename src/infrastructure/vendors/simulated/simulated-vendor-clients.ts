// src/infrastructure/vendors/simulated/simulated-vendor-clients.ts
import { VendorClientRegistry } from '../vendor-client-registry.interface';
import { SimulationControl } from './simulation-control';

function vendorError(code: string): Error & { code: string } {
  const err = new Error(`Simulated vendor error: ${code}`) as Error & { code: string };
  err.code = code;
  return err;
}

/**
 * Deterministic in-process stand-ins for all six vendor transports. Nothing
 * here touches a network or a real registry, and the results are scripted by
 * the input so a demo is repeatable:
 *
 *   BVN / NIN        ending 000 -> not found; ending 999 -> no match; otherwise matches
 *   AML screening    name containing "Sanctioned" -> 97% UNSC match (true match);
 *                    "Similar" -> 85% match (ambiguous); otherwise clear
 *   CKYC             no existing record, fresh upload succeeds
 *   Digilocker       consent granted, document fetched and signed
 *   Video KYC        session created, completes only via its (HMAC-signed) webhook
 *
 * Any vendor can be switched into a transient outage via SimulationControl.
 */
export function buildSimulatedVendorClients(control: SimulationControl): VendorClientRegistry {
  let sessionCounter = 0;

  const amlMatches = (fullName: string) => {
    const name = fullName.toLowerCase();
    const confidence = name.includes('sanctioned') ? 97 : name.includes('similar') ? 85 : 0;
    if (confidence === 0) return [];
    return [
      {
        matchedList: 'UNSC',
        matchedName: fullName,
        matchConfidence: confidence,
        matchedAttributes: { simulated: true },
        riskScore: confidence,
      },
    ];
  };

  const screening = (fullName: string, id: string) => {
    const matches = amlMatches(fullName);
    return {
      vendorScreeningId: id,
      matchCount: matches.length,
      matches,
      highestRiskScore: matches[0]?.riskScore ?? 0,
      highestConfidence: matches[0]?.matchConfidence ?? 0,
    };
  };

  return {
    digilocker: {
      exchangeAuthCode: () => {
        control.assertUp('digilocker');
        return Promise.resolve({
          accessToken: 'sim-access',
          refreshToken: 'sim-refresh',
          expiresAt: new Date(Date.now() + 3_600_000),
        });
      },
      refreshAccessToken: () =>
        Promise.resolve({
          accessToken: 'sim-access',
          refreshToken: 'sim-refresh',
          expiresAt: new Date(Date.now() + 3_600_000),
        }),
      revokeToken: () => Promise.resolve(),
      fetchDocument: (_token, documentType) => {
        control.assertUp('digilocker');
        return Promise.resolve({
          documentType,
          base64Content: Buffer.from('simulated document').toString('base64'),
          pkcs7Signature: 'sim-signature',
          extractedFields: {
            name: 'Simulated Customer',
            dateOfBirth: '1990-01-01',
            documentNumber: `SIM-${documentType}`,
          },
        });
      },
      getConsentStatus: () => {
        control.assertUp('digilocker');
        return Promise.resolve('GRANTED' as const);
      },
    },
    ckyc: {
      search: () => {
        control.assertUp('ckyc');
        return Promise.resolve({ found: false });
      },
      download: () => Promise.reject(vendorError('record-not-found')),
      upload: () => {
        control.assertUp('ckyc');
        return Promise.resolve({ success: true, kin: '10000000000001' });
      },
      uploadBatch: (records) =>
        Promise.resolve({
          batchId: 'sim-batch',
          results: records.map((r) => ({
            customerId: r.customerId,
            success: true,
            kin: '10000000000001',
          })),
        }),
    },
    videoKyc: {
      createSession: () => {
        control.assertUp('video_kyc');
        sessionCounter += 1;
        const sessionId = `sim-session-${sessionCounter}`;
        return Promise.resolve({ sessionId, sessionUrl: `https://simulated.invalid/${sessionId}` });
      },
      fetchRecordingUrl: (sessionId) =>
        Promise.resolve(`https://simulated.invalid/recordings/${sessionId}`),
    },
    amlScreening: {
      screenRealTime: (request) => {
        control.assertUp('aml_screening');
        return Promise.resolve(
          screening(request.fullName, `sim-scr-${request.customerId}-${Date.now()}`),
        );
      },
      screenBatch: (request) => {
        control.assertUp('aml_screening');
        return Promise.resolve({
          batchId: 'sim-batch',
          results: request.entities.map((e) => ({
            customerId: e.customerId,
            response: screening(e.fullName, `sim-scr-${e.customerId}`),
          })),
        });
      },
      registerOngoingMonitoring: (customerId) =>
        Promise.resolve({ monitoringWebhookId: `sim-monitor-${customerId}` }),
    },
    bvn: {
      verifyBvn: (bvn) => {
        control.assertUp('bvn');
        if (bvn.endsWith('000')) return Promise.reject(vendorError('bvn-not-found'));
        return Promise.resolve({
          bvn,
          fullName: 'Simulated Customer',
          dateOfBirth: '1990-01-01',
          phoneNumber: '08000000000',
          matchStatus: bvn.endsWith('999') ? ('NO_MATCH' as const) : ('MATCH' as const),
        });
      },
    },
    nin: {
      verifyNin: (nin) => {
        control.assertUp('nin');
        if (nin.endsWith('000')) return Promise.reject(vendorError('nin-not-found'));
        return Promise.resolve({
          nin,
          fullName: 'Simulated Customer',
          dateOfBirth: '1990-01-01',
          phoneNumber: '08000000000',
          matchStatus: nin.endsWith('999') ? ('NO_MATCH' as const) : ('MATCH' as const),
        });
      },
    },
  };
}
