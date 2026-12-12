import test from 'node:test';
import assert from 'node:assert/strict';
import { newRoomCode, ROOM_CODE } from './online.js';

test('room links always contain five valid characters even at the end of the alphabet', (t) => {
  let calls = 0;
  t.mock.method(crypto, 'getRandomValues', (bytes) => {
    bytes.fill(calls++ === 0 ? 255 : 247);
    return bytes;
  });
  const code = newRoomCode();
  assert.equal(code, '99999');
  assert.match(code, ROOM_CODE);
});
