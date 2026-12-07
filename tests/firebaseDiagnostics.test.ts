import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  classifyFirebaseError,
  shouldTreatConnectivityAsOffline,
  validateFirebaseConfig,
} from '../src/lib/firebaseDiagnostics';

test('validateFirebaseConfig accepts complete firebase-applet-config.json and rejects incomplete configs', () => {
  const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
  const rawConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));

  const validRes = validateFirebaseConfig(rawConfig);
  assert.equal(validRes.valid, true);
  assert.deepEqual(validRes.missingFields, []);
  assert.equal(validRes.diagnostic, null);

  const missingDb = validateFirebaseConfig({ ...rawConfig, firestoreDatabaseId: '' });
  assert.equal(missingDb.valid, false);
  assert.deepEqual(missingDb.missingFields, ['firestoreDatabaseId']);
  assert.equal(missingDb.diagnostic?.category, 'config');

  const placeholderKey = validateFirebaseConfig({ ...rawConfig, apiKey: 'MY_API_KEY' });
  assert.equal(placeholderKey.valid, false);
  assert.deepEqual(placeholderKey.missingFields, ['apiKey']);
  assert.equal(placeholderKey.diagnostic?.category, 'config');
});

test('classifyFirebaseError distinguishes network, auth, permission, config, and quota errors', () => {
  const networkErr = classifyFirebaseError({
    code: 'auth/network-request-failed',
    message: 'Firebase: Error (auth/network-request-failed).',
  });
  assert.equal(networkErr.category, 'network');

  const firestoreOfflineErr = classifyFirebaseError(
    new Error('Failed to get document because the client is offline.')
  );
  assert.equal(firestoreOfflineErr.category, 'network');

  const unauthDomain = classifyFirebaseError(
    {
      code: 'auth/unauthorized-domain',
      message: 'Firebase: Error (auth/unauthorized-domain).',
    },
    { hostname: 'ais-pre-example.run.app' }
  );
  assert.equal(unauthDomain.category, 'config');
  assert.ok(unauthDomain.userMessage.includes('ais-pre-example.run.app'));

  const dbNotFound = classifyFirebaseError({
    code: 'not-found',
    message: 'Database "(default)" not found in project.',
  });
  assert.equal(dbNotFound.category, 'config');

  const wrappedPermissionErr = classifyFirebaseError(
    new Error(
      JSON.stringify({
        error: '7 PERMISSION_DENIED: Missing or insufficient permissions.',
        operationType: 'list',
        path: 'tasks',
      })
    )
  );
  assert.equal(wrappedPermissionErr.category, 'permission');
  assert.ok(wrappedPermissionErr.technicalMessage.includes('tasks'));

  const badCreds = classifyFirebaseError({
    code: 'auth/invalid-credential',
    message: 'Firebase: Error (auth/invalid-credential).',
  });
  assert.equal(badCreds.category, 'auth');

  const quotaErr = classifyFirebaseError({
    code: 'resource-exhausted',
    message: 'Quota exceeded.',
  });
  assert.equal(quotaErr.category, 'quota');
});

test('shouldTreatConnectivityAsOffline prevents false offline states on config/permission errors or reachable probes', () => {
  // Even if navigator.onLine reports false, a successful live probe overrides it
  assert.equal(
    shouldTreatConnectivityAsOffline({
      browserOnline: false,
      probeSucceeded: true,
      probeCategory: null,
    }),
    false
  );

  // Config or permission errors must never be misclassified as offline
  assert.equal(
    shouldTreatConnectivityAsOffline({
      browserOnline: false,
      probeSucceeded: false,
      probeCategory: 'config',
    }),
    false
  );
  assert.equal(
    shouldTreatConnectivityAsOffline({
      browserOnline: true,
      probeSucceeded: false,
      probeCategory: 'permission',
    }),
    false
  );

  // Real network probe failure IS offline/unreachable even if navigator.onLine says true
  assert.equal(
    shouldTreatConnectivityAsOffline({
      browserOnline: true,
      probeSucceeded: false,
      probeCategory: 'network',
    }),
    true
  );
});
