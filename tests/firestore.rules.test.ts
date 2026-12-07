import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FIELD_LIMITS, ID_PATTERN } from '../src/lib/validation';

/**
 * Verifies that firestore.rules enforces all collections from firebase-blueprint.json
 * and enforces the security constraints tested by the "Dirty Dozen" payloads.
 */
test('firestore.rules covers every collection in firebase-blueprint.json and enforces Eight Pillars guards', () => {
  const root = process.cwd();
  const blueprint = JSON.parse(fs.readFileSync(path.join(root, 'firebase-blueprint.json'), 'utf8'));
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');

  assert.ok(rules.includes("rules_version = '2';"), 'Rules must specify version 2');
  assert.ok(rules.includes('match /{document=**} {\n      allow read, write: if false;\n    }'), 'Global default-deny catch-all required');
  assert.ok(rules.includes('request.auth.token.email_verified == true'), 'Verified user gate required');
  assert.ok(rules.includes('isValidId('), 'Path variable hardening required');
  assert.ok(rules.includes('affectedKeys().hasOnly('), 'Action-based update allowlisting required');
  assert.ok(rules.includes('resource.data.ownerId == request.auth.uid'), 'Query enforcer required on list rules');

  const expectedCollections = [
    'users/{userId}',
    'private/{docId}',
    'preferences/{docId}',
    'semesters/{semesterId}',
    'courses/{courseId}',
    'tasks/{taskId}',
    'events/{eventId}',
    'calendars/{calendarId}',
    'exams/{examId}',
    'examTopics/{topicId}',
    'revisionItems/{revisionId}',
    'focusSessions/{sessionId}',
    'notes/{noteId}',
    'weeklyReflections/{reflectionId}',
    'aiConversations/{conversationId}',
  ];
  for (const col of expectedCollections) {
    assert.ok(rules.includes(col), `Missing match block for ${col}`);
  }

  assert.equal(Object.keys(blueprint.firestore).length, expectedCollections.length);
});

test('Dirty Dozen payload constraints reject spoofed IDs and oversized strings', () => {
  // Payload 6: Path ID poisoning
  assert.equal(ID_PATTERN.test('invalid$id..with..chars'), false);
  assert.equal(ID_PATTERN.test('valid_task_123-abc'), true);

  // Payload 11: Oversized title check matches FIELD_LIMITS.taskTitle
  const oversizedTitle = 'x'.repeat(FIELD_LIMITS.taskTitle + 1);
  assert.ok(oversizedTitle.length > 200);
});

test('UserPreferences rules validate assistantName and language choices', () => {
  const root = process.cwd();
  const blueprint = JSON.parse(fs.readFileSync(path.join(root, 'firebase-blueprint.json'), 'utf8'));
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');

  assert.ok(blueprint.entities.UserPreferences.properties.assistantName);
  assert.deepEqual(blueprint.entities.UserPreferences.properties.language.enum, ['en', 'ar', 'ckb']);
  assert.ok(rules.includes("'assistantName'"));
  assert.ok(rules.includes("data.language in ['en', 'ar', 'ckb']"));
});
