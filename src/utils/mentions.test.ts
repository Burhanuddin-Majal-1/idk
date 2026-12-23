import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGroupChatContext,
  extractMentionTokens,
  formatContextWindow,
  formatPricingPerMillion,
  getActiveMentionQuery,
  replaceActiveMention,
  resolveMentionedAIs,
  sanitizeHandle,
  suggestHandleFromModelId,
  validateAIHandle,
  validateModelId,
} from './mentions';

const SAMPLE_AIS = [
  { handle: 'claude', displayName: 'Claude Sonnet', systemPrompt: 'Be concise.' },
  { handle: 'gpt4o', displayName: 'GPT-4o Mini', systemPrompt: 'Be analytical.' },
  { handle: 'llama', displayName: 'Llama 3.3', systemPrompt: '' },
];

test('extractMentionTokens finds unique lowercase mentions without emails', () => {
  const tokens = extractMentionTokens('Hey @Claude and @gpt4o, email me at test@example.com or (@LLAMA) @claude');
  assert.deepEqual(tokens, ['claude', 'gpt4o', 'llama']);
});

test('resolveMentionedAIs broadcasts all models on @all', () => {
  const result = resolveMentionedAIs('Compare tradeoffs @all', SAMPLE_AIS);
  assert.equal(result.isAll, true);
  assert.equal(result.targets.length, 3);
  assert.deepEqual(result.tokens, ['all']);
});

test('resolveMentionedAIs selects only named handles and ignores unknown ones', () => {
  const result = resolveMentionedAIs('@claude and @unknown what do you think?', SAMPLE_AIS);
  assert.equal(result.isAll, false);
  assert.deepEqual(result.targets.map((a) => a.handle), ['claude']);
  assert.deepEqual(result.tokens, ['claude']);
});

test('resolveMentionedAIs returns empty when no mentions present', () => {
  const result = resolveMentionedAIs('Just chatting with teammates here.', SAMPLE_AIS);
  assert.equal(result.isAll, false);
  assert.equal(result.targets.length, 0);
});

test('getActiveMentionQuery and replaceActiveMention handle mid-sentence completion', () => {
  const active = getActiveMentionQuery('Ask @cl please', 7);
  assert.deepEqual(active, { query: 'cl', startIndex: 4, endIndex: 7 });

  const replaced = replaceActiveMention('Ask @cl please', 'claude', 7);
  assert.equal(replaced.nextText, 'Ask @claude please');
  assert.equal(replaced.nextCaret, 12);
});

test('sanitizeHandle and suggestHandleFromModelId normalize OpenRouter identifiers', () => {
  assert.equal(sanitizeHandle('@My-Model! 123'), 'my-model123');
  assert.equal(sanitizeHandle('---alpha'), 'alpha');
  assert.equal(suggestHandleFromModelId('meta-llama/llama-3.3-70b-instruct:free'), 'llama3370binst');
  assert.equal(suggestHandleFromModelId('anthropic/claude-sonnet-4'), 'claudesonnet4');
});

test('validateAIHandle blocks reserved @all and duplicates', () => {
  assert.ok(validateAIHandle('all', ['claude']));
  assert.ok(validateAIHandle('claude', ['claude']));
  assert.equal(validateAIHandle('gemini', ['claude']), null);
});

test('buildGroupChatContext maps own AI turns to assistant and others to tagged user turns', () => {
  const messages = buildGroupChatContext(
    SAMPLE_AIS[0],
    [
      { senderType: 'user', senderName: 'Maya', content: 'Hi @all' },
      { senderType: 'ai', senderName: '@gpt4o', content: 'Hello from GPT.' },
      { senderType: 'ai', senderName: '@claude', content: 'Hello from Claude.' },
    ],
    10
  );
  assert.equal(messages[0].role, 'system');
  assert.equal(messages[1].role, 'user');
  assert.equal(messages[1].content, '[Maya]: Hi @all');
  assert.equal(messages[2].role, 'user');
  assert.equal(messages[2].content, '[@gpt4o]: Hello from GPT.');
  assert.equal(messages[3].role, 'assistant');
  assert.equal(messages[3].content, 'Hello from Claude.');
});

test('formatPricingPerMillion, formatContextWindow, and validateModelId format accurately', () => {
  assert.equal(formatPricingPerMillion('0'), 'Free');
  assert.equal(formatPricingPerMillion('0.000003'), '$3.00 / 1M');
  assert.equal(formatContextWindow(128000), '128K');
  assert.equal(formatContextWindow(1000000), '1M');
  assert.equal(validateModelId('openai/gpt-4o-mini'), true);
  assert.equal(validateModelId('bad model id!'), false);
});
