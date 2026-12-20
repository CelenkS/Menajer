import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionFocus } from '../src/render/focus.js';

test('camera focus leans toward the players gathered near the ball', () => {
  // Arrange: ball on the halfway line, a cluster of players 10 m toward the right goal, one far away
  const S = { ball: { x: 50, y: 34, vx: 0, vy: 0 }, players: [{ x: 60, y: 30 }, { x: 61, y: 33 }, { x: 59, y: 36 }, { x: 5, y: 34 }] };
  // Act
  const f = actionFocus(S);
  // Assert: pulled right toward the cluster, not toward the far player, and still near the ball
  assert.ok(f.x > 51.5 && f.x < 56, `x ${f.x}`);
});

test('camera focus pans ahead of a long pass and stays on the pitch', () => {
  const S = { ball: { x: 100, y: 34, vx: 25, vy: 0 }, players: [] };
  const f = actionFocus(S);
  assert.ok(f.x > 100 && f.x <= 105, `x ${f.x}`);
  const still = actionFocus({ ball: { x: 40, y: 20, vx: 0, vy: 0 }, players: [] });
  assert.equal(still.x, 40); assert.equal(still.y, 20);
});
