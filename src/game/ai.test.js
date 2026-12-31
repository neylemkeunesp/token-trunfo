import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  createGame, startChoosing, playRound, continueAfterReveal, getTieContenders,
} from './rules.js';
import { chooseAIPlay } from './ai.js';

const data = JSON.parse(fs.readFileSync(new URL('../data/cards.json', import.meta.url), 'utf8'));

test('human player always starts the game when present, even with high rng', () => {
  const s = createGame(['Você', 'Beto', 'Cida', 'Duda'], data.cards, () => 0.99, {
    aiFlags: [false, true, true, true],
  });
  assert.equal(s.currentPlayerIndex, 0);
  assert.equal(s.players[s.currentPlayerIndex].isAI, false);

  const mixed = createGame(['IA A', 'Você', 'IA B'], data.cards, () => 0.99, {
    aiFlags: [true, false, true],
  });
  assert.equal(mixed.currentPlayerIndex, 1);
});

test('createGame marks players according to aiFlags (P1 human, others AI)', () => {
  const s = createGame(['Você', 'Beto', 'Cida', 'Duda'], data.cards, () => 0.3, {
    aiFlags: [false, true, true, true],
  });
  assert.deepEqual(s.players.map((p) => p.isAI), [false, true, true, true]);
  assert.equal(s.players[0].pile.length, 9);

  const hotseat = createGame(['A', 'B'], data.cards, () => 0.3);
  assert.ok(hotseat.players.every((p) => p.isAI === false));
});

test('chooseAIPlay always returns a valid attribute and respects nitroMode', () => {
  let seed = 42;
  const rng = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const s = createGame(['Você', 'Beto', 'Cida'], data.cards, rng, { nitro: false, aiFlags: [false, true, true] });
  s.currentPlayerIndex = 1;
  startChoosing(s);
  for (let i = 0; i < 200; i++) {
    const choice = chooseAIPlay(s, data.attributes, data.cards, rng);
    assert.ok(data.attributes.some((a) => a.key === choice.key));
    assert.equal(choice.nitro, false);
  }
});

test('AI never wastes Nitro on TRUNFO and uses it on a hopeless card when inversion wins', () => {
  const attrDefs = [
    { key: 'intel', label: 'Intel', unit: 'pts', direction: 'high', icon: '' },
    { key: 'speed', label: 'Vel', unit: 'tok/s', direction: 'high', icon: '' },
  ];
  const deck = [];
  for (let i = 0; i < 10; i++) {
    deck.push({
      id: `1${i}`, group: 1, letter: 'B', isTrunfo: false, name: `Modelo ${i}`,
      values: { intel: 100, speed: 180 },
    });
  }
  const weakCard = { id: '2A', group: 2, letter: 'A', isTrunfo: false, name: 'Fraco', values: { intel: 10, speed: 20 } };
  const trunfoWeak = { id: '1D', group: 1, letter: 'D', isTrunfo: true, name: 'Trunfo', values: { intel: 10, speed: 20 } };

  const s = createGame(['Beto', 'Rival'], [...deck, weakCard], () => 0.1, { nitro: true, aiFlags: [true, true] });
  s.players[0].pile = [weakCard];
  s.currentPlayerIndex = 0;
  startChoosing(s);
  const c = chooseAIPlay(s, attrDefs, [...deck, weakCard], () => 0.5);
  assert.equal(c.nitro, true, 'AI should use Nitro to invert losing direction');

  s.players[0].pile = [trunfoWeak];
  const ct = chooseAIPlay(s, attrDefs, [...deck, trunfoWeak], () => 0.5);
  assert.equal(ct.nitro, false, 'AI must not spend Nitro on TRUNFO');
});

test('20 full AI-only games run to completion with card conservation', () => {
  let seed = 7;
  const rng = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  for (let g = 0; g < 20; g++) {
    const s = createGame(['B1', 'B2', 'B3', 'B4'], data.cards, rng, {
      nitro: g % 2 === 1,
      aiFlags: [true, true, true, true],
    });
    let steps = 0;
    while (s.phase !== 'gameover' && steps < 3000) {
      startChoosing(s);
      const choice = chooseAIPlay(s, data.attributes, data.cards, rng);
      playRound(s, choice.key, data.attributes, getTieContenders(s), choice.nitro);
      if (s.phase === 'reveal') continueAfterReveal(s);
      const total = s.players.reduce((sum, p) => sum + p.pile.length, 0) + s.pile.length;
      assert.equal(total, 36);
      steps++;
    }
    assert.equal(s.phase, 'gameover', `game ${g} finished (steps=${steps})`);
    const winner = s.players.find((p) => p.id === s.winnerId);
    assert.equal(winner.pile.length, 36);
  }
});
