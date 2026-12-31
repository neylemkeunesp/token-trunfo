import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  createGame, startChoosing, playRound, continueAfterReveal,
  getTieContenders, checkGameOver,
} from './rules.js';

const data = JSON.parse(fs.readFileSync(new URL('../data/cards.json', import.meta.url), 'utf8'));
const ATTRS = data.attributes;

function card(id, letter, values, extra = {}) {
  return {
    id, group: Number(id[0]), letter, isTrunfo: false,
    name: `Modelo ${id}`, year: 2026, version: 'Max', creator: 'Lab', emoji: '🧠',
    values: { intel: 50, speed: 150, price: 10, latency: 12, omn: 10, ...values },
    ...extra,
  };
}

function totalCards(state) {
  return state.players.reduce((sum, p) => sum + p.pile.length, 0) + state.pile.length;
}

function fixedRng(value = 0) {
  return () => value;
}

/** Build a game with explicitly assigned piles so tests are order-independent. */
function setup(piles, options = {}) {
  const names = piles.map((_, i) => `J${i + 1}`);
  const s = createGame(names, piles.flat(), fixedRng(0), options);
  s.players.forEach((p, i) => { p.pile = piles[i].slice(); });
  s.currentPlayerIndex = 0;
  s.phase = 'choose';
  return s;
}

test('card data has 36 unique cards, 9 groups A-D, 1 TRUNFO and all 5 attributes', () => {
  assert.equal(data.cards.length, 36);
  assert.equal(new Set(data.cards.map((c) => c.id)).size, 36);
  assert.equal(data.attributes.length, 5);
  assert.equal(data.attributes.find((a) => a.key === 'price').direction, 'low');
  assert.equal(data.attributes.find((a) => a.key === 'price').direction, 'low');
  assert.equal(data.attributes.find((a) => a.key === 'latency').direction, 'low');
  assert.equal(data.cards.filter((c) => c.isTrunfo).length, 1);
  assert.equal(data.cards.find((c) => c.isTrunfo).id, '1D');
  for (let g = 1; g <= 9; g++) {
    assert.deepEqual(
      data.cards.filter((c) => c.group === g).map((c) => c.letter).sort(),
      ['A', 'B', 'C', 'D'],
    );
  }
  for (const c of data.cards) {
    assert.equal(c.id, `${c.group}${c.letter}`);
    assert.ok(c.creator, `${c.id} creator present`);
    assert.equal(new Set(data.cards.filter((x) => !x.isTrunfo).map((x) => x.releaseSlug)).size, 35, '35 distinct models');
    assert.equal(typeof c.image, 'string', `${c.id} image path`);
    assert.ok(fs.existsSync(new URL(`../../public/${c.image}`, import.meta.url)), `${c.id} image file exists: ${c.image}`);
    assert.ok(c.photoCredit && c.photoUrl, `${c.id} has photo attribution`);
    for (const a of data.attributes) {
      assert.equal(typeof c.values[a.key], 'number', `${c.id}.${a.key}`);
      if (a.key !== 'omn') assert.ok(c.values[a.key] >= 0, `${c.id}.${a.key} non-negative`);
    }
  }
});

test('createGame deals all cards evenly among 4 players', () => {
  const s = createGame(['Ana', 'Beto', 'Cida', 'Duda'], data.cards, fixedRng(0.1));
  assert.equal(s.phase, 'privacy');
  assert.deepEqual(s.players.map((p) => p.pile.length), [9, 9, 9, 9]);
  assert.equal(new Set(s.players.flatMap((p) => p.pile.map((c) => c.id))).size, 36);
  assert.equal(totalCards(s), 36);
});

test('high and low attribute directions pick the right winner', () => {
  const A = card('1A', 'A', { intel: 80, latency: 15 });
  const B = card('1B', 'B', { intel: 120, latency: 9 });
  const s = setup([[A], [B]]);
  playRound(s, 'intel', ATTRS);
  assert.equal(s.lastResult.winnerPlayerId, 'p2');
  assert.equal(totalCards(s), 2);
  assert.deepEqual(s.players[1].pile.map((c) => c.id).sort(), ['1A', '1B']);

  const s2 = setup([[A], [B]]);
  playRound(s2, 'latency', ATTRS);
  assert.equal(s2.lastResult.winnerPlayerId, 'p2');
});

test('TRUNFO beats B/C/D regardless of attribute values', () => {
  const T = card('1A', 'A', { intel: 1 }, { isTrunfo: true });
  const B = card('1B', 'B', { intel: 999 });
  const s = setup([[T], [B]]);
  playRound(s, 'intel', ATTRS);
  assert.equal(s.lastResult.trunfoPlayed, true);
  assert.equal(s.lastResult.trunfoBlocked, false);
  assert.equal(s.lastResult.winnerPlayerId, 'p1');
  assert.equal(totalCards(s), 2);
});

test('TRUNFO is blocked by any A card', () => {
  const T = card('1D', 'D', { intel: 215 }, { isTrunfo: true });
  const A = card('2A', 'A', { intel: 50 });
  const B = card('1B', 'B', { intel: 1 });
  const s = setup([[T], [A], [B]]);
  playRound(s, 'intel', ATTRS);
  assert.equal(s.lastResult.trunfoPlayed, true);
  assert.equal(s.lastResult.trunfoBlocked, true);
  assert.equal(s.lastResult.winnerPlayerId, 'p2');
  assert.equal(s.lastResult.entries.find((e) => e.playerId === 'p1').reason, 'Bloqueado por carta A');
  assert.equal(totalCards(s), 3);
});

test('tie creates a dispute pile and restricts the tie-break contenders', () => {
  const A = card('1A', 'A', { intel: 100, speed: 150 });
  const B = card('1B', 'B', { intel: 100, speed: 160 });
  const C = card('1C', 'C', { intel: 10, speed: 999 });
  const s = setup([[A], [B], [C]]);
  playRound(s, 'intel', ATTRS);
  assert.equal(s.lastResult.tie, true);
  assert.deepEqual(s.lastResult.tiePlayerIds, ['p1', 'p2']);
  assert.equal(s.pile.length, 3);
  assert.equal(totalCards(s), 3);
  assert.deepEqual(getTieContenders(s), ['p1', 'p2']);
  assert.equal(s.currentPlayerIndex, 0);

  continueAfterReveal(s);
  assert.equal(s.phase, 'choose');
  playRound(s, 'speed', ATTRS, getTieContenders(s));
  assert.equal(s.lastResult.tie, false);
  assert.equal(s.lastResult.winnerPlayerId, 'p2');
  assert.equal(s.pile.length, 0);
  assert.equal(s.players[1].pile.length, 3);
  assert.equal(totalCards(s), 3);
});

test('a tied player initiates the tie-break, not the initiator of the tied round', () => {
  const A = card('1A', 'A', { intel: 10, speed: 150 });
  const B = card('1B', 'B', { intel: 100, speed: 160 });
  const C = card('1C', 'C', { intel: 100, speed: 140 });
  const s = setup([[A], [B], [C]]);
  playRound(s, 'intel', ATTRS);
  assert.equal(s.lastResult.tie, true);
  assert.deepEqual(s.lastResult.tiePlayerIds, ['p2', 'p3']);
  assert.equal(s.currentPlayerIndex, 1);
});

test('tie-break initiator follows table order clockwise from current chooser', () => {
  const A = card('1A', 'A', { intel: 100, speed: 150 });
  const B = card('1B', 'B', { intel: 100, speed: 140 });
  const C = card('1C', 'C', { intel: 10, speed: 120 });
  const s = setup([[A], [B], [C]]);
  s.currentPlayerIndex = 2; // J3 chooses, J1 and J2 tie
  playRound(s, 'intel', ATTRS);
  assert.deepEqual(s.lastResult.tiePlayerIds, ['p1', 'p2']);
  assert.equal(s.currentPlayerIndex, 0); // wraps around from J3 to J1
});

test('repeated ties never duplicate cards in the dispute pile', () => {
  // All cards tied in intel; tie-break also ties on price; resolved by speed.
  const A = card('1A', 'A', { intel: 100, price: 10, speed: 150 });
  const B = card('1B', 'B', { intel: 100, price: 10, speed: 160 });
  const s = setup([[A], [B]]);
  playRound(s, 'intel', ATTRS);
  assert.equal(s.pile.length, 2);
  continueAfterReveal(s);
  playRound(s, 'price', ATTRS, getTieContenders(s));
  assert.equal(s.pile.length, 2, 'reused cards must not be added twice');
  assert.equal(totalCards(s), 2);
  continueAfterReveal(s);
  playRound(s, 'speed', ATTRS, getTieContenders(s));
  assert.equal(s.lastResult.winnerPlayerId, 'p2');
  assert.equal(s.pile.length, 0);
  assert.equal(s.players[1].pile.length, 2);
  assert.equal(totalCards(s), 2);
});

test('tied player without cards reuses the last card played', () => {
  const A = card('1A', 'A', { intel: 100, speed: 150, latency: 20 });
  const B = card('1B', 'B', { intel: 100, speed: 150, latency: 10 });
  const s = setup([[A], [B]]);
  playRound(s, 'intel', ATTRS); // tie, both piles empty, cards in dispute
  assert.equal(s.players[0].pile.length, 0);
  continueAfterReveal(s);
  playRound(s, 'speed', ATTRS, getTieContenders(s)); // tie again, reuse both
  assert.equal(s.lastResult.tie, true);
  assert.equal(s.lastResult.entries.every((e) => e.reused), true);
  assert.equal(s.pile.length, 2);
  continueAfterReveal(s);
  playRound(s, 'latency', ATTRS, getTieContenders(s)); // Beto wins with 10s
  assert.equal(s.lastResult.winnerPlayerId, 'p2');
  assert.equal(s.players[1].pile.length, 2);
  assert.equal(totalCards(s), 2);
});

test('Overclock inverts direction once per player and only in nitro mode', () => {
  const A = card('1A', 'A', { intel: 80 });
  const B = card('1B', 'B', { intel: 120 });
  const s = setup([[A], [B]], { nitro: true });
  playRound(s, 'intel', ATTRS, null, true);
  assert.equal(s.lastResult.inverted, true);
  assert.equal(s.lastResult.winnerPlayerId, 'p1'); // lower intel wins
  assert.equal(s.players[0].nitroAvailable, false);
  assert.equal(s.players[1].nitroAvailable, true);

  const s2 = setup([[A], [B]], { nitro: false });
  assert.throws(() => playRound(s2, 'intel', ATTRS, null, true), /Overclock indisponível/);
});

test('game over transfers remaining dispute pile to the last player with cards', () => {
  const A = card('1A', 'A', { intel: 100 });
  const B = card('1B', 'B', { intel: 10 });
  const s = setup([[A], [B]]);
  playRound(s, 'intel', ATTRS);
  assert.equal(s.phase, 'gameover');
  assert.equal(s.winnerId, 'p1');
  assert.equal(s.players[0].pile.length, 2);
  assert.equal(totalCards(s), 2);
  checkGameOver(s); // idempotent
  assert.equal(s.players[0].pile.length, 2);
});

test('startChoosing skips players with empty piles', () => {
  const s = setup([[], [], data.cards.slice(0, 2), []]);
  s.phase = 'privacy';
  startChoosing(s);
  assert.equal(s.phase, 'choose');
  assert.equal(s.currentPlayerIndex, 2);
});
