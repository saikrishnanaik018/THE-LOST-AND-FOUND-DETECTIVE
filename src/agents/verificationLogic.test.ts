import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBlindQuestionsFromHiddenDetails,
  evaluateAnswerFallback,
  generateHandoffCode,
  sanitizeFoundItemForClient,
} from './verificationLogic';

test('sanitizeFoundItemForClient hides found photo and hidden details when locked', () => {
  const foundItem = {
    id: 12,
    type: 'found',
    imageUrl: '/src/assets/images/secret.jpg',
    serialNumber: 'SN-999',
    hiddenDetails: [
      {
        id: 'hd1',
        label: 'Hinge sticker',
        answer: 'Teal geometric mountain sticker',
        questionPrompt: 'What sticker is inside the right earcup hinge?',
      },
    ],
  };

  const locked = sanitizeFoundItemForClient(foundItem, false);
  assert.equal(locked.imageUrl, '');
  assert.equal(locked.photoLocked, true);
  assert.equal(locked.serialNumber, '');
  assert.equal(locked.hiddenDetails.length, 0);

  const unlocked = sanitizeFoundItemForClient(foundItem, true);
  assert.equal(unlocked.imageUrl, '/src/assets/images/secret.jpg');
  assert.equal(unlocked.photoLocked, false);
  assert.equal(unlocked.serialNumber, 'SN-999');
  assert.equal(unlocked.hiddenDetails.length, 0);
});

test('buildBlindQuestionsFromHiddenDetails generates targeted questions without answers', () => {
  const qs = buildBlindQuestionsFromHiddenDetails(
    [
      {
        id: 'hd1',
        label: 'Inner hinge sticker',
        answer: 'Teal mountain sticker',
        questionPrompt: 'What sticker is hidden inside the right earcup hinge?',
      },
    ],
    'Headphones'
  );
  assert.equal(qs.length, 1);
  assert.equal(qs[0].question, 'What sticker is hidden inside the right earcup hinge?');
  assert.ok(!JSON.stringify(qs[0]).includes('Teal mountain'));
});

test('evaluateAnswerFallback scores matching and non-matching answers accurately', () => {
  const pass = evaluateAnswerFallback('There is a teal mountain triangle sticker on the right hinge', 'Teal geometric mountain sticker on right hinge');
  const fail = evaluateAnswerFallback('Plain black plastic with no stickers at all', 'Teal geometric mountain sticker on right hinge');
  assert.equal(pass.passed, true);
  assert.ok(pass.score >= 60);
  assert.equal(fail.passed, false);
});

test('generateHandoffCode produces NB-XXXX code', () => {
  const code = generateHandoffCode(5);
  assert.match(code, /^NB-\d{4}$/);
});
