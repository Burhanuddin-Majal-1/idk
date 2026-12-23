import test from 'node:test';
import assert from 'node:assert/strict';

/**
 * Mirrors the exact Firestore rules validation constraints for fast local
 * regression checks against the Dirty Dozen security payloads.
 */
const ID_RE = /^[a-zA-Z0-9_-]+$/;
const HANDLE_RE = /^[a-z0-9][a-z0-9_-]*$/;
const MODEL_RE = /^[a-zA-Z0-9._:/-]+$/;

function isValidId(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && ID_RE.test(id);
}

function isValidGroupPayload(data: Record<string, unknown>, authUid: string, emailVerified: boolean): boolean {
  if (!emailVerified) return false;
  const required = ['name', 'description', 'ownerId', 'ownerName', 'visibility', 'aiCount', 'messageCount', 'createdAt', 'updatedAt'];
  const keys = Object.keys(data);
  if (!required.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => required.includes(k))) return false;
  return (
    typeof data.name === 'string' && data.name.length >= 1 && data.name.length <= 80 &&
    typeof data.description === 'string' && data.description.length <= 240 &&
    data.ownerId === authUid && isValidId(data.ownerId) &&
    typeof data.ownerName === 'string' && data.ownerName.length >= 1 && data.ownerName.length <= 60 &&
    (data.visibility === 'public' || data.visibility === 'private') &&
    data.aiCount === 0 &&
    data.messageCount === 0
  );
}

function isValidAIPayload(data: Record<string, unknown>, groupId: string, aiId: string, authUid: string): boolean {
  const required = ['groupId', 'modelId', 'handle', 'displayName', 'systemPrompt', 'addedBy', 'createdAt'];
  const keys = Object.keys(data);
  if (!required.every((k) => keys.includes(k)) || !keys.every((k) => required.includes(k))) return false;
  return (
    isValidId(groupId) && isValidId(aiId) &&
    data.groupId === groupId &&
    data.handle === aiId &&
    typeof data.handle === 'string' && data.handle.length >= 1 && data.handle.length <= 24 && HANDLE_RE.test(data.handle) &&
    typeof data.modelId === 'string' && data.modelId.length >= 3 && data.modelId.length <= 120 && MODEL_RE.test(data.modelId) &&
    typeof data.displayName === 'string' && data.displayName.length >= 1 && data.displayName.length <= 80 &&
    typeof data.systemPrompt === 'string' && data.systemPrompt.length <= 2000 &&
    data.addedBy === authUid
  );
}

test('rejects identity spoofing on group creation', () => {
  const payload = {
    name: 'Test Room',
    description: '',
    ownerId: 'victim_uid',
    ownerName: 'Victim',
    visibility: 'public',
    aiCount: 0,
    messageCount: 0,
    createdAt: 'server',
    updatedAt: 'server',
  };
  assert.equal(isValidGroupPayload(payload, 'attacker_uid', true), false);
});

test('rejects shadow fields and unverified emails on group creation', () => {
  const base = {
    name: 'Test Room',
    description: '',
    ownerId: 'u1',
    ownerName: 'Alex',
    visibility: 'public',
    aiCount: 0,
    messageCount: 0,
    createdAt: 'server',
    updatedAt: 'server',
  };
  assert.equal(isValidGroupPayload({ ...base, isOfficial: true }, 'u1', true), false);
  assert.equal(isValidGroupPayload(base, 'u1', false), false);
  assert.equal(isValidGroupPayload(base, 'u1', true), true);
});

test('rejects ID poisoning, cross-group orphans, and invalid handles', () => {
  assert.equal(isValidId('a'.repeat(129)), false);
  assert.equal(isValidId('room/evil'), false);
  assert.equal(
    isValidAIPayload(
      {
        groupId: 'groupB',
        modelId: 'openai/gpt-4o-mini',
        handle: 'gpt4o',
        displayName: 'GPT-4o mini',
        systemPrompt: '',
        addedBy: 'u1',
        createdAt: 'server',
      },
      'groupA',
      'gpt4o',
      'u1'
    ),
    false
  );
  assert.equal(
    isValidAIPayload(
      {
        groupId: 'groupA',
        modelId: 'openai/gpt-4o-mini',
        handle: 'Bad Handle!',
        displayName: 'GPT-4o mini',
        systemPrompt: '',
        addedBy: 'u1',
        createdAt: 'server',
      },
      'groupA',
      'Bad Handle!',
      'u1'
    ),
    false
  );
});
