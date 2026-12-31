import './style.css';
import data from './data/cards.json';
import {
  createGame, startChoosing, playRound, continueAfterReveal,
  getCurrentPlayer, formatValue, getTieContenders,
} from './game/rules.js';
import { chooseAIPlay } from './game/ai.js';

const app = document.getElementById('app');
const STORAGE_KEY = 'token-trunfo-state-v1';
const THEME_KEY = 'token-trunfo-theme';

let theme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';

function themeLabel() {
  return theme === 'dark' ? '☀️ Claro' : '🌙 Escuro';
}

function themeButton() {
  return `<button type="button" class="btn ghost small theme-btn" data-theme-toggle aria-label="Alternar tema">${themeLabel()}</button>`;
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-theme-toggle]');
  if (!btn) return;
  theme = theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(THEME_KEY, theme); } catch (err) { /* storage disabled */ }
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#080d1a' : '#0284c7');
  document.querySelectorAll('[data-theme-toggle]').forEach((b) => { b.textContent = themeLabel(); });
});

function attrIcon(key, extraClass = '') {
  const paths = {
    intel: '<rect x="6.5" y="6.5" width="11" height="11" rx="2.5"/><path d="M9.5 2.5v4M14.5 2.5v4M9.5 17.5v4M14.5 17.5v4M2.5 9.5h4M2.5 14.5h4M17.5 9.5h4M17.5 14.5h4"/><circle cx="12" cy="12" r="2.2"/>',
    speed: '<path d="M13 2.5L4.8 13.5H11L10 21.5L19.2 10.5H13L13 2.5Z"/>',
    price: '<circle cx="12" cy="12" r="8.8"/><path d="M14.8 8.6c-.7-.8-1.7-1.2-2.9-1.2-1.7 0-2.9.9-2.9 2.2 0 2.8 5.8 1.4 5.8 4.2 0 1.3-1.2 2.2-3 2.2-1.4 0-2.5-.5-3.1-1.4"/><path d="M12 5.5v1.9M12 16.6v1.9"/>',
    latency: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.8 1.6"/><path d="M9.5 2.5h5"/><path d="M12 2.5v3.5"/>',
    omn: '<path d="M12 3l7.2 2.8v5.6c0 4.7-3.1 8-7.2 9.6-4.1-1.6-7.2-4.9-7.2-9.6V5.8L12 3z"/><path d="M8.8 12l2.2 2.2 4.2-4.4"/>',
  };
  const body = paths[key] || '<path d="M12 3.2l2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.8-5.4 2.8 1-6-4.3-4.2 6-.9L12 3.2Z"/>';
  return `<svg ${extraClass ? `class="${extraClass}" ` : ''}viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="20" height="20" aria-hidden="true">${body}</svg>`;
}

function robotIcon(size = 14) {
  return `<svg class="robot-svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="7" width="16" height="12" rx="3"/><path d="M12 3v4"/><circle cx="12" cy="3" r="1"/><circle cx="9" cy="13" r="0.6" fill="currentColor"/><circle cx="15" cy="13" r="0.6" fill="currentColor"/><path d="M2 11v4M22 11v4"/></svg>`;
}

/** @type {any} */
let state = null;
let playerNameInputs = ['Você', 'Beto', 'Cida', 'Duda'];
let playerCount = 4;
let aiFlags = [false, true, true, true];
let nitroMode = false;
let selectedAttr = null;
let pendingNitro = false;
let showHelp = false;
let aiThinking = false;
let aiTimer = null;

function esc(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function attrByKey(key) {
  return data.attributes.find((a) => a.key === key);
}

function saveState() {
  if (!state) return;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch (e) { /* storage disabled */ }
}

function clearSavedState() {
  try { localStorage.removeItem(STORAGE_KEY); }
  catch (e) { /* storage disabled */ }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || !Array.isArray(s.players) || !s.players.length) return null;
    if (!['privacy', 'choose', 'reveal', 'gameover'].includes(s.phase)) return null;
    return s;
  } catch (e) { return null; }
}

function clearAITimer() {
  if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
  aiThinking = false;
}

function scheduleAIRound() {
  clearAITimer();
  aiThinking = true;
  render();
  aiTimer = setTimeout(() => {
    aiThinking = false;
    aiTimer = null;
    if (!state || state.phase !== 'choose' || showHelp) { render(); return; }
    const cur = getCurrentPlayer(state);
    if (!cur || !cur.isAI) { proceedTurn(); return; }
    try {
      const choice = chooseAIPlay(state, data.attributes, data.cards, Math.random);
      playRound(state, choice.key, data.attributes, getTieContenders(state), choice.nitro);
    } catch (err) { alert(err.message); }
    selectedAttr = null;
    pendingNitro = false;
    render();
  }, 1050);
}

function proceedTurn() {
  if (!state || state.phase === 'gameover') return render();
  const cur = getCurrentPlayer(state);
  if (!cur) return render();
  if (cur.isAI) {
    startChoosing(state);
    scheduleAIRound();
  } else {
    const humanCount = state.players.filter((p) => !p.isAI).length;
    if (humanCount > 1) {
      state.phase = 'privacy';
      render();
    } else {
      startChoosing(state);
      selectedAttr = null;
      pendingNitro = false;
      render();
    }
  }
}

function resumeGame() {
  if (!state) return render();
  const cur = state.phase !== 'gameover' ? getCurrentPlayer(state) : null;
  if (cur && cur.isAI && (state.phase === 'choose' || state.phase === 'privacy')) {
    if (state.phase === 'privacy') startChoosing(state);
    scheduleAIRound();
  } else {
    render();
  }
}

function render() {
  saveState();
  if (showHelp) return renderHelpOverlay();
  if (!state) return renderSetup();
  if (aiThinking && state.phase === 'choose') return renderAIThinking();
  if (state.phase === 'privacy') return renderPrivacy();
  if (state.phase === 'choose') return renderChoose();
  if (state.phase === 'reveal') return renderReveal();
  if (state.phase === 'gameover') return renderGameOver();
}

function rulesList() {
  return `
    <ul>
      <li>Cada jogador vê só a <strong>carta do topo</strong> do seu monte. O Jogador 1 humano começa.</li>
      <li>Na sua vez, escolha um atributo (▲ maior vence / ▼ menor vence) com base nas métricas oficiais do <a href="https://artificialanalysis.ai/leaderboards/models" target="_blank" rel="noopener noreferrer"><strong>Artificial Analysis</strong></a>:
        <ul>
          <li>🧠 <strong>Inteligência AA</strong> — ▲ maior <em>Intelligence Index</em> vence.</li>
          <li>⚡ <strong>Velocidade</strong> — ▲ maior geração em <em>tokens por segundo</em> vence.</li>
          <li>💰 <strong>Preço de saída</strong> — ▼ <strong>menor</strong> custo de <strong>US$ por 1 milhão de tokens de saída</strong> vence (barato é bom!).</li>
          <li>⏱️ <strong>Latência (1ª resp.)</strong> — ▼ <strong>menor</strong> tempo em segundos até a primeira resposta vence (modelos que "pensam" muito podem demorar!).</li>
          <li>🎯 <strong>Omnisciência AA</strong> — ▲ maior <em>Omniscience Index</em> (precisão factual / resistência a alucinações) vence — valores podem ser negativos.</li>
        </ul>
      </li>
      <li>Quem vence leva as cartas da rodada para o fundo do monte e <strong>escolhe o próximo atributo</strong>.</li>
      <li><strong>TRUNFO AGI (carta 1D)</strong>: vence automaticamente cartas <strong>B, C e D</strong>. Perde apenas para cartas com letra <strong>A</strong>.</li>
      <li>Empate: cartas vão para o monte de disputa e só os empatados desempatam com outro atributo. Se um empatado ficar sem cartas, reutiliza a última que jogou, sem duplicar cartas.</li>
      <li><strong>Modo Overclock</strong> (opcional): 1x por jogador na partida, inverte ▲/▼ do atributo escolhido só naquela rodada (ex.: fazer modelos caros ou mais lentos ganharem!).</li>
      <li><strong>Modo IA</strong>: por padrão os assentos 2 a 4 são IAs 🤖 que jogam sozinhas; toque em IA/Humano na montagem para alternar e jogar com amigos no modo passa-e-joga.</li>
      <li>Vence quem ficar com todas as <strong>${data.cards.length} cartas</strong> (35 modelos + TRUNFO AGI).</li>
    </ul>
  `;
}

function photoCreditsBlock() {
  const labs = new Map();
  for (const c of data.cards) {
    if (!labs.has(c.creator)) labs.set(c.creator, c.photoUrl);
  }
  return `
    <details class="rules-box credits-box">
      <summary>Fontes de dados e marcas (Artificial Analysis)</summary>
      <p class="photo-credits-intro">
        Métricas extraídas da tabela pública de modelos do <a href="https://artificialanalysis.ai/leaderboards/models" target="_blank" rel="noopener noreferrer">Artificial Analysis</a> (dezembro/2026): Intelligence Index, Output Speed (tokens/s), Output Price (US$ por 1M tokens de saída), Time to First Token / primeira resposta (s) e Omniscience Index. Cada carta usa a configuração do modelo com maior Intelligence Index entre as que têm as 5 métricas publicadas. Logotipos das marcas pertencem aos seus respectivos proprietários. Projeto independente de fãs, sem vínculo oficial com a Artificial Analysis nem com os laboratórios. A carta <strong>AGI</strong> é fictícia e representa o TRUNFO pelas regras do jogo.
      </p>
      <ul class="photo-credits-list">
        ${Array.from(labs.entries()).map(([lab, url]) => `<li><strong>${esc(lab)}</strong> — <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">logo/marca original</a></li>`).join('')}
      </ul>
    </details>
  `;
}

function renderHelpOverlay() {
  app.innerHTML = `
    <div class="shell">
      <div class="help-topbar">${themeButton()}</div>
      <section class="panel gameover-panel">
        <p class="eyebrow">Token Trunfo</p>
        <h2 class="winner-title">Como jogar</h2>
        <div class="rules-inline">${rulesList()}</div>
        ${photoCreditsBlock()}
        <div class="setup-actions"><button class="btn primary" id="closeHelp">Fechar</button></div>
      </section>
    </div>
  `;
  document.getElementById('closeHelp').addEventListener('click', () => { showHelp = false; resumeGame(); });
}

function heroArt() {
  return `
    <div class="hero-art" aria-hidden="true">
      <svg class="hero-art-svg" viewBox="0 0 880 214" role="presentation">
        <defs>
          <radialGradient id="tt-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.34"/>
            <stop offset="100%" stop-color="var(--accent-2)" stop-opacity="0"/>
          </radialGradient>
          <linearGradient id="tt-chip" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="var(--accent)"/>
            <stop offset="100%" stop-color="var(--accent-2)"/>
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="880" height="214" rx="16" fill="var(--hero-band-bg)"/>
        <circle cx="440" cy="107" r="135" fill="url(#tt-glow)"/>
        <!-- Circuit traces and neural links -->
        <g stroke="var(--accent)" stroke-width="1.8" stroke-opacity="0.38" fill="none">
          <path d="M90 52 L210 52 L290 76 M90 107 L210 107 L290 107 M90 162 L210 162 L290 138"/>
          <path d="M210 52 L290 107 M210 162 L290 107 M210 107 L290 76 M210 107 L290 138"/>
          <path d="M550 76 L640 52 L790 52 M550 107 L640 107 L790 107 M550 138 L640 162 L790 162"/>
          <path d="M640 52 L550 107 M640 162 L550 107 M640 107 L550 76 M640 107 L550 138"/>
          <path d="M90 76 H150 L182 108 M790 76 H730 L700 106 M90 138 H150 L182 106 M790 138 H730 L700 108"/>
        </g>
        <!-- Nodes -->
        <g fill="var(--accent)">
          <circle cx="90" cy="52" r="7"/><circle cx="90" cy="107" r="7"/><circle cx="90" cy="162" r="7"/>
          <circle cx="210" cy="52" r="9"/><circle cx="210" cy="107" r="9"/><circle cx="210" cy="162" r="9"/>
          <circle cx="290" cy="76" r="8"/><circle cx="290" cy="138" r="8"/>
          <circle cx="640" cy="52" r="9"/><circle cx="640" cy="107" r="9"/><circle cx="640" cy="162" r="9"/>
          <circle cx="790" cy="52" r="7"/><circle cx="790" cy="107" r="7"/><circle cx="790" cy="162" r="7"/>
        </g>
        <g fill="var(--gold)">
          <circle cx="290" cy="107" r="8"/><circle cx="550" cy="76" r="8"/><circle cx="550" cy="138" r="8"/>
        </g>
        <!-- Central AI chip -->
        <g>
          <rect x="350" y="42" width="180" height="130" rx="20" fill="url(#tt-chip)"/>
          <rect x="368" y="60" width="144" height="94" rx="12" fill="var(--paper)"/>
          <g stroke="var(--accent)" stroke-width="5" stroke-linecap="round">
            <path d="M382 32v10M410 32v10M440 32v10M470 32v10M498 32v10"/>
            <path d="M382 172v10M410 172v10M440 172v10M470 172v10M498 172v10"/>
          </g>
          <text x="440" y="114" text-anchor="middle" font-family="Bebas Neue, Impact, sans-serif" font-size="46" fill="var(--accent)" letter-spacing="2">IA</text>
          <text x="440" y="138" text-anchor="middle" font-family="Source Sans 3, sans-serif" font-weight="700" font-size="12" fill="var(--muted)">36 CARTAS</text>
        </g>
        <!-- Bottom accent bar -->
        <rect x="0" y="206" width="880" height="8" fill="url(#tt-chip)"/>
      </svg>
    </div>
  `;
}

function renderSetup() {
  const saved = loadState();
  app.innerHTML = `
    <div class="shell">
      <div class="setup-topbar">${themeButton()}</div>
      <header class="hero">
        <p class="eyebrow">Jogo de cartas • Benchmarks reais do Artificial Analysis</p>
        <h1><span class="hero-top">TOKEN TRUNFO</span><span class="hero-sub">Duelo de Modelos de IA</span></h1>
        ${heroArt()}
        <p class="lede">Dispute benchmarks reais: Claude, GPT, Gemini, DeepSeek, Grok, Qwen e mais. Escolha o atributo certo e fique com todas as 36 cartas.</p>
      </header>

      ${saved ? `
        <div class="continue-bar">
          <span>Partida salva: ${esc(saved.players.map((p) => p.name).join(' × '))} • rodada ${saved.round}</span>
          <button class="btn primary small" id="continueBtn">Continuar partida</button>
        </div>
      ` : ''}

      <section class="panel setup-panel">
        <div class="panel-head">
          <h2>Montar mesa</h2>
          <p>Jogador 1 (você) contra as IAs 🤖 — ou toque em IA/Humano para alternar os demais assentos.</p>
        </div>

        <div class="player-count">
          <span class="label">Número de jogadores</span>
          <div class="segmented">
            ${[2, 3, 4].map((n) => `<button class="seg ${playerCount === n ? 'active' : ''}" data-count="${n}">${n}</button>`).join('')}
          </div>
        </div>

        <div class="names-grid">
          ${Array.from({ length: playerCount }).map((_, i) => `
            <div class="field ${i === 0 ? 'you' : ''}">
              <div class="field-head">
                <span class="seat-label"><span class="seat-num">${i + 1}</span>${i === 0 ? 'Jogador 1 (você)' : `Jogador ${i + 1}`}</span>
                ${i === 0
                  ? '<span class="role-badge human">👤 Humano</span>'
                  : `<button type="button" class="role-badge ${aiFlags[i] ? 'ai' : 'human'}" data-aitoggle="${i}">${aiFlags[i] ? `${robotIcon(13)} IA` : '👤 Humano'}</button>`}
              </div>
              <input type="text" maxlength="18" data-name="${i}" value="${esc(playerNameInputs[i] || '')}" placeholder="Nome do jogador ${i + 1}" />
            </div>
          `).join('')}
        </div>

        <label class="toggle-row">
          <input type="checkbox" id="nitroToggle" ${nitroMode ? 'checked' : ''} />
          <span><strong>Modo Overclock</strong> — cada jogador pode inverter ▲/▼ uma vez por partida</span>
        </label>

        <div class="setup-actions">
          <button id="startBtn" class="btn primary">Embaralhar e jogar</button>
          <button id="helpBtn" class="btn ghost">Como jogar</button>
        </div>

        <details class="rules-box">
          <summary>Regras completas</summary>
          ${rulesList()}
        </details>
        ${photoCreditsBlock()}
      </section>
      <footer class="footer-note">35 modelos de IA + TRUNFO AGI • dados do Artificial Analysis (dez/2026) • marcas pertencem aos respectivos laboratórios • projeto independente</footer>
    </div>
  `;

  app.querySelectorAll('[data-count]').forEach((btn) => {
    btn.addEventListener('click', () => { playerCount = Number(btn.getAttribute('data-count')); render(); });
  });
  app.querySelectorAll('[data-aitoggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-aitoggle'));
      aiFlags[idx] = !aiFlags[idx];
      render();
    });
  });
  app.querySelectorAll('[data-name]').forEach((inp) => {
    inp.addEventListener('input', (e) => { playerNameInputs[Number(inp.getAttribute('data-name'))] = e.target.value; });
  });
  document.getElementById('nitroToggle').addEventListener('change', (e) => { nitroMode = e.target.checked; });
  document.getElementById('helpBtn').addEventListener('click', () => { showHelp = true; render(); });
  const cont = document.getElementById('continueBtn');
  if (cont) cont.addEventListener('click', () => {
    state = saved;
    selectedAttr = null;
    pendingNitro = false;
    resumeGame();
  });
  document.getElementById('startBtn').addEventListener('click', () => {
    const names = playerNameInputs.slice(0, playerCount).map((n, i) => n.trim() || (i === 0 ? 'Você' : `IA ${i}`));
    const flags = aiFlags.slice(0, playerCount);
    flags[0] = false;
    try {
      state = createGame(names, data.cards, Math.random, { nitro: nitroMode, aiFlags: flags });
      selectedAttr = null;
      pendingNitro = false;
      proceedTurn();
    } catch (err) { alert(err.message); }
  });
}

function topbar() {
  return `
    <div class="topbar">
      <div class="topbar-left">
        <button class="btn ghost small" id="backHome">← Início</button>
        <button class="btn ghost small" id="helpBtn">? Regras</button>
      </div>
      <div class="topbar-right">
        <div class="round-badge">Rodada ${state.round}</div>
        ${themeButton()}
      </div>
    </div>
  `;
}

function bindTopbar() {
  document.getElementById('backHome').addEventListener('click', () => {
    if (confirm('Voltar ao início? A partida atual fica salva para continuar depois.')) {
      clearAITimer();
      saveState();
      state = null;
      render();
    }
  });
  document.getElementById('helpBtn').addEventListener('click', () => { clearAITimer(); showHelp = true; render(); });
}

function renderTurnStatus() {
  if (state.phase === 'gameover') return '';
  const cur = getCurrentPlayer(state);
  const totalRounds = `Rodada ${state.round}`;
  let main = '';
  if (state.phase === 'choose' && cur) {
    main = cur.isAI
      ? `${robotIcon(16)} <span><strong>${esc(cur.name)}</strong> está escolhendo...</span>`
      : `<span class="turn-pulse-dot"></span><span>Sua vez — escolha um atributo</span>`;
  } else if (state.phase === 'reveal' && state.lastResult) {
    const r = state.lastResult;
    const winEntry = r.entries.find((e) => e.winner);
    main = winEntry
      ? `<span>Última rodada: <strong>${esc(winEntry.playerName)}</strong> venceu com ${esc(winEntry.card.name)}</span>`
      : `<span>Empate na última rodada — monte de disputa acumulado</span>`;
  } else if (state.phase === 'privacy' && cur) {
    main = `<span>Vez de <strong>${esc(cur.name)}</strong> na mesa</span>`;
  }
  return `
    <div class="turn-status">
      <div class="turn-status-main"><span class="turn-text">${main}</span></div>
      <span class="turn-status-round">${totalRounds}</span>
    </div>
  `;
}

function renderScoreboard() {
  return `
    ${renderTurnStatus()}
    <div class="scoreboard">
      ${state.players.map((p, idx) => {
        const isTurn = idx === state.currentPlayerIndex && state.phase === 'choose';
        const isRoundWinner = state.phase === 'reveal' && state.lastResult && state.lastResult.winnerPlayerId === p.id;
        const active = isTurn || isRoundWinner;
        const out = p.pile.length === 0;
        const pct = (p.pile.length / 32) * 100;
        return `
          <div class="score ${active ? 'active' : ''} ${out ? 'out' : ''}">
            ${isTurn ? '<span class="turn-pill">NA VEZ</span>' : ''}
            ${isRoundWinner ? '<span class="turn-pill win-pill">VENCEU</span>' : ''}
            <div class="score-top">
              <span class="score-name">${p.isAI ? `<span class="score-ai-ico">${robotIcon(14)}</span>` : ''}${esc(p.name)}</span>
              <span class="score-count">${p.pile.length}</span>
            </div>
            <div class="score-bar"><div class="score-fill" style="width:${pct}%"></div></div>
            ${state.nitroMode ? `<div class="nitro-tag ${p.nitroAvailable ? '' : 'used'}">${p.nitroAvailable ? '⚡ Overclock' : 'Overclock usado'}</div>` : ''}
          </div>
        `;
      }).join('')}
    </div>
    ${state.pile.length > 0 ? `<div class="pile-badge"><span class="pile-stack" aria-hidden="true"></span>Monte de disputa: <strong>${state.pile.length} carta(s)</strong></div>` : ''}
  `;
}

function cardBackArt() {
  return `
    <div class="card-back" aria-hidden="true">
      <div class="card-back-frame">
        <div class="card-back-star">${attrIcon('intel')}</div>
        <div class="card-back-mono">TT</div>
        <div class="card-back-rule"></div>
        <div class="card-back-brand">TOKEN TRUNFO</div>
      </div>
    </div>
  `;
}

function renderPrivacy() {
  const current = getCurrentPlayer(state);
  const tieIds = getTieContenders(state);
  const tieNote = tieIds ? `<p class="tie-note">Desempate entre: <strong>${tieIds.map((id) => esc(state.players.find((p) => p.id === id)?.name || '')).join(' × ')}</strong></p>` : '';
  app.innerHTML = `
    <div class="shell game-shell">
      ${topbar()}
      ${renderScoreboard()}
      <section class="panel privacy-panel">
        <p class="eyebrow">Passe o dispositivo para</p>
        ${cardBackArt()}
        <h2 class="big-name">${esc(current.name)}</h2>
        <p class="privacy-deliver">Entregue o aparelho para <strong>${esc(current.name)}</strong></p>
        ${tieNote}
        <p class="lede">Só ${esc(current.name)} deve ver a próxima carta.</p>
        <button class="btn primary big" id="revealMyCard">Ver minha carta</button>
      </section>
    </div>
  `;
  bindTopbar();
  document.getElementById('revealMyCard').addEventListener('click', () => {
    startChoosing(state);
    selectedAttr = null;
    pendingNitro = false;
    render();
  });
}

function renderCard(card, opts = {}) {
  const { highlightKey = null, showValues = true, compact = false, winner = false, dim = false, inverted = false } = opts;
  return `
    <div class="car-card ${compact ? 'compact' : ''} ${winner ? 'winner' : ''} ${dim ? 'dim' : ''} ${card.isTrunfo ? 'trunfo' : ''}" style="--lab-color:${esc(card.creatorColor || '#38bdf8')}">
      <div class="car-card-top">
        <span class="car-id">${esc(card.id)}</span>
        <span class="car-top-badges">
          ${card.isTrunfo ? '<span class="trunfo-badge">TRUNFO</span>' : ''}
          <span class="car-year">${card.isTrunfo ? 'Regra especial' : esc(card.creator)}</span>
        </span>
      </div>
      <div class="car-visual">
        <div class="car-photo">
          ${card.image ? `<img src="${esc(import.meta.env.BASE_URL + card.image)}" alt="${esc(card.name)}" loading="lazy" onerror="this.parentElement.classList.add('failed')" />` : ''}
          <div class="car-emoji-fallback">${card.emoji}</div>
        </div>
        <div class="car-nameplate">
          <div class="car-name">${esc(card.name)}</div>
          <div class="car-version">${esc(card.mode || card.version)} • ${card.isTrunfo ? 'Carta lendária' : (card.isOpenWeights ? 'Pesos abertos' : 'Proprietário')}</div>
        </div>
      </div>
      <div class="attrs">
        ${data.attributes.map((a) => {
          const val = card.values[a.key];
          const hl = highlightKey === a.key;
          const dir = hl && inverted ? (a.direction === 'high' ? 'low' : 'high') : a.direction;
          return `
            <div class="attr-row ${hl ? 'hl' : ''} ${hl && inverted ? 'inverted' : ''}">
              <span class="attr-icon">${attrIcon(a.key)}</span>
              <span class="attr-label">${esc(a.label)}</span>
              <span class="attr-dir ${dir}">${dir === 'high' ? '▲' : '▼'}</span>
              <span class="attr-val">${showValues ? esc(formatValue(val, a)) : '—'}</span>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function renderAIThinking() {
  const cur = getCurrentPlayer(state);
  app.innerHTML = `
    <div class="shell game-shell">
      ${topbar()}
      ${renderScoreboard()}
      <section class="panel privacy-panel ai-thinking-panel">
        <div class="ai-robot">${robotIcon(64)}</div>
        <h2 class="big-name">${esc(cur.name)}</h2>
        <p class="lede">A IA está pensando na jogada e escolhendo o atributo...</p>
        <div class="loading-dots"><span></span><span></span><span></span></div>
      </section>
    </div>
  `;
  bindTopbar();
}

function renderChoose() {
  const current = getCurrentPlayer(state);
  const card = current.pile[0];
  const tieIds = getTieContenders(state);
  const tieNote = tieIds ? `<div class="banner warn">Desempate! Só ${tieIds.map((id) => esc(state.players.find((p) => p.id === id)?.name || '')).join(' × ')} disputam esta rodada. Escolha outro atributo.</div>` : '';
  const canNitro = state.nitroMode && current.nitroAvailable;
  const chosenAttr = selectedAttr ? attrByKey(selectedAttr) : null;
  const effectiveDir = chosenAttr ? (pendingNitro ? (chosenAttr.direction === 'high' ? 'low' : 'high') : chosenAttr.direction) : null;
  const confirmLabel = !chosenAttr
    ? 'Comparar cartas'
    : pendingNitro
      ? `Comparar: ${effectiveDir === 'high' ? '▲ maior' : '▼ menor'} valor vence`
      : `Comparar em ${chosenAttr.label} — ${effectiveDir === 'high' ? '▲ maior' : '▼ menor'} vence`;

  app.innerHTML = `
    <div class="shell game-shell">
      ${topbar()}
      ${renderScoreboard()}
      ${tieNote}
      <section class="choose-layout">
        <div class="choose-card-col">
          <p class="eyebrow">Carta de ${esc(current.name)}</p>
          ${renderCard(card, { highlightKey: selectedAttr, showValues: true, inverted: pendingNitro })}
          <p class="card-count-note">Você tem <strong>${current.pile.length}</strong> carta(s) no monte.</p>
          <details class="card-source-details">
            <summary>Fontes e créditos da carta</summary>
            <div class="card-source-body">
              ${card.source ? `<p class="source-note">Ficha: ${esc(card.source)}</p>` : ''}
              ${card.photoCredit ? `<p class="source-note">Foto: ${esc(card.photoCredit)} • Wikimedia Commons</p>` : ''}
            </div>
          </details>
        </div>
        <div class="choose-action-col">
          <div class="panel choose-panel">
            <div class="panel-head">
              <h2>Escolha o atributo</h2>
              <p>▲ maior vence • ▼ menor vence</p>
            </div>
            <div class="attr-buttons">
              ${data.attributes.map((a) => {
                const dir = selectedAttr === a.key && pendingNitro ? (a.direction === 'high' ? 'low' : 'high') : a.direction;
                return `
                  <button type="button" class="attr-btn ${selectedAttr === a.key ? 'selected' : ''}" data-attr="${a.key}">
                    <span class="attr-btn-icon">${attrIcon(a.key)}</span>
                    <span class="attr-btn-main">
                      <span class="attr-btn-label">${esc(a.label)}</span>
                      <span class="attr-btn-value">${esc(formatValue(card.values[a.key], a))}</span>
                    </span>
                    <span class="attr-btn-dir ${dir}">${dir === 'high' ? '▲ maior' : '▼ menor'}</span>
                  </button>
                `;
              }).join('')}
            </div>
            ${canNitro ? `
              <label class="nitro-choice ${pendingNitro ? 'on' : ''}">
                <input type="checkbox" id="nitroToggleRound" ${pendingNitro ? 'checked' : ''} />
                <span><strong>⚡ Usar Overclock</strong> — inverte a direção do atributo nesta rodada (1x na partida)</span>
              </label>
            ` : ''}
            <button id="confirmAttr" class="btn primary big confirm-btn" ${!selectedAttr ? 'disabled' : ''}>
              ${confirmLabel}
            </button>
          </div>
        </div>
      </section>
    </div>
  `;

  bindTopbar();
  app.querySelectorAll('[data-attr]').forEach((btn) => {
    btn.addEventListener('click', () => { selectedAttr = btn.getAttribute('data-attr'); render(); });
  });
  const nitroChk = document.getElementById('nitroToggleRound');
  if (nitroChk) nitroChk.addEventListener('change', (e) => { pendingNitro = e.target.checked; render(); });
  document.getElementById('confirmAttr').addEventListener('click', () => {
    if (!selectedAttr) return;
    const tieIdsNow = getTieContenders(state);
    try {
      playRound(state, selectedAttr, data.attributes, tieIdsNow, pendingNitro);
      selectedAttr = null;
      pendingNitro = false;
      render();
    } catch (err) { alert(err.message); }
  });
}

function renderReveal() {
  const r = state.lastResult;
  if (!r) { state.phase = 'privacy'; return render(); }
  const baseAttr = attrByKey(r.attributeKey);
  const attr = { ...baseAttr, direction: r.inverted ? (baseAttr.direction === 'high' ? 'low' : 'high') : baseAttr.direction };
  const winner = r.entries.find((e) => e.winner);
  const isGameOver = state.phase === 'gameover';
  const tieIds = r.tie ? r.tiePlayerIds : null;
  const tieNames = tieIds ? tieIds.map((id) => state.players.find((p) => p.id === id)?.name || '').filter(Boolean) : [];

  const better = (v, ref) => (attr.direction === 'high' ? Number(v) > Number(ref) : Number(v) < Number(ref));
  const nonElimVals = r.entries.filter((e) => !e.eliminated).map((e) => Number(e.value));
  const scaleVals = nonElimVals.length ? nonElimVals : r.entries.map((e) => Number(e.value));
  const minV = Math.min(...scaleVals);
  const maxV = Math.max(...scaleVals);
  const specialTrunfoWin = r.trunfoPlayed && !r.trunfoBlocked;
  const nonTrunfoPool = r.entries.filter((e) => !e.card.isTrunfo);

  app.innerHTML = `
    <div class="shell game-shell">
      ${topbar()}
      ${renderScoreboard()}

      <section class="reveal-panel">
        <div class="reveal-head">
          <p class="eyebrow">Atributo disputado</p>
          <div class="reveal-attr-bar">
            <h2 class="reveal-attr">${attrIcon(attr.key, 'attr-hero-icon')} <span>${esc(attr.label)}</span> <span class="dir-pill ${attr.direction}">${attr.direction === 'high' ? '▲ maior vence' : '▼ menor vence'}</span></h2>
          </div>
          ${r.inverted ? '<div class="banner nitro-banner">⚡ Overclock ativado — direção invertida!</div>' : ''}
          ${r.trunfoPlayed ? `<div class="banner trunfo-banner">${r.trunfoBlocked ? '🛡️ Trunfo bloqueado por carta A! Disputa entre as cartas A.' : '⭐ SUPER TRUNFO na mesa!'}</div>` : ''}
          <div class="result-banner ${winner ? 'win' : ''} ${r.tie ? 'tie' : ''}">
            ${winner
              ? `🏆 <strong>${winner.playerName && state.players.find((p) => p.id === winner.playerId)?.isAI ? '🤖 ' : ''}${esc(winner.playerName)}</strong> venceu a rodada com <strong>${esc(winner.card.name)}</strong> (${esc(formatValue(winner.value, attr))})`
              : `🤝 Empate! ${esc(tieNames.join(' × '))} vão desempatar. As ${r.entries.length} cartas ficaram no monte de disputa.`}
          </div>
          <div class="reveal-actions">
            ${isGameOver
              ? `<button class="btn primary big" id="toGameOver">Ver resultado final</button>`
              : `<button class="btn primary big" id="nextRound">${r.tie ? 'Fazer desempate' : 'Próxima rodada'}</button>`}
            <button type="button" class="btn ghost focus-btn" id="toggleFocusAttr" aria-pressed="false">Focar no atributo</button>
          </div>
        </div>

        <div class="reveal-cards">
          ${r.entries.map((e, idx) => {
            const isTrunfoWinnerSpecial = specialTrunfoWin && e.card.isTrunfo;
            const isBlocked = (r.trunfoBlocked && e.card.letter !== 'A') || (specialTrunfoWin && !e.card.isTrunfo);
            const eligiblePool = r.trunfoBlocked ? r.entries.filter((o) => o.card.letter === 'A') : r.entries;
            const pool = specialTrunfoWin ? (isTrunfoWinnerSpecial ? r.entries : nonTrunfoPool) : eligiblePool;
            const ordinal = isTrunfoWinnerSpecial ? 1 : (1 + pool.filter((o) => better(o.value, e.value)).length);
            const showOrdinal = !(r.trunfoBlocked && isBlocked);
            const barPct = maxV === minV ? 100 : Math.max(12, Math.round(12 + ((Number(e.value) - minV) / (maxV - minV)) * 88));
            const reasonText = e.reason || (isBlocked ? (r.trunfoBlocked ? 'Trunfo bloqueado' : 'Bloqueada pelo TRUNFO') : '');
            return `
              <div class="reveal-entry" style="--i:${idx}">
                <div class="reveal-owner ${e.winner ? 'winner' : ''}">
                  <span class="owner-name">${state.players.find((p) => p.id === e.playerId)?.isAI ? `<span class="score-ai-ico">${robotIcon(14)}</span>` : ''}${esc(e.playerName)}</span>
                  ${e.winner ? '<span class="owner-badge">Venceu</span>' : ''}
                  ${r.tie && Array.isArray(r.tiePlayerIds) && r.tiePlayerIds.includes(e.playerId) ? '<span class="owner-badge tie-badge">Empatado</span>' : ''}
                  ${!e.winner && reasonText ? `<span class="owner-reason">${esc(reasonText)}</span>` : ''}
                  ${e.reused ? '<span class="owner-reason">carta reutilizada</span>' : ''}
                </div>
                <div class="compare-rank ${isBlocked ? 'blocked' : ''}">
                  <span class="compare-pos" title="Posição ordinal no atributo">${showOrdinal ? `${ordinal}º` : '—'}</span>
                  <span class="compare-bar" aria-hidden="true"><span class="compare-bar-fill" style="width:${barPct}%"></span></span>
                  ${isTrunfoWinnerSpecial ? '<span class="compare-tag">Regra TRUNFO</span>' : ''}
                </div>
                ${renderCard(e.card, { highlightKey: r.attributeKey, showValues: true, compact: true, winner: e.winner, dim: !e.winner && !r.tie, inverted: r.inverted })}
                <button type="button" class="expand-card-btn">Ver todos</button>
              </div>
            `;
          }).join('')}
        </div>


      </section>
    </div>
  `;

  bindTopbar();
  const focusBtn = document.getElementById('toggleFocusAttr');
  if (focusBtn) focusBtn.addEventListener('click', () => {
    const wrap = app.querySelector('.reveal-cards');
    if (!wrap) return;
    const on = wrap.classList.toggle('focus-mode');
    focusBtn.textContent = on ? 'Mostrar todos' : 'Focar no atributo';
    focusBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  app.querySelectorAll('.expand-card-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const entry = btn.closest('.reveal-entry');
      if (!entry) return;
      const expanded = entry.classList.toggle('expanded');
      btn.textContent = expanded ? 'Ocultar' : 'Ver todos';
    });
  });
  const next = document.getElementById('nextRound');
  if (next) next.addEventListener('click', () => { continueAfterReveal(state); proceedTurn(); });
  const end = document.getElementById('toGameOver');
  if (end) end.addEventListener('click', () => { state.phase = 'gameover'; render(); });
}

function renderGameOver() {
  const winner = state.players.find((p) => p.id === state.winnerId);
  const ranking = [...state.players].sort((a, b) => b.pile.length - a.pile.length);
  const confettiColors = ['var(--accent)', 'var(--gold)', 'var(--accent-2)', '#e76f51'];
  const confetti = Array.from({ length: 24 }).map((_, i) => `<i style="--x:${(i * 41) % 98}%;--d:-${(i * 0.37).toFixed(2)}s;--r:${(i * 37) % 360}deg;--c:${confettiColors[i % confettiColors.length]}"></i>`).join('');
  app.innerHTML = `
    <div class="shell">
      <div class="help-topbar">${themeButton()}</div>
      <section class="panel gameover-panel">
        <div class="confetti" aria-hidden="true">${confetti}</div>
        <div class="trophy-medal" aria-hidden="true">
          <svg viewBox="0 0 64 64" width="64" height="64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12h24v14a12 12 0 0 1-24 0V12Z" fill="var(--gold)" fill-opacity="0.25"/><path d="M20 16H11v4a8 8 0 0 0 9 8M44 16h9v4a8 8 0 0 1-9 8"/><path d="M32 38v10M22 52h20M26 48h12"/><path d="M32 17l1.8 3.6 4 .6-2.9 2.8.7 4-3.6-1.9-3.6 1.9.7-4-2.9-2.8 4-.6L32 17Z" fill="var(--gold)"/></svg>
        </div>
        <p class="eyebrow">Fim de jogo</p>
        <h2 class="winner-title">${winner ? esc(winner.name) : 'Empate'} ${winner ? 'venceu!' : ''}</h2>
        <p class="lede">${winner ? `${esc(winner.name)} ficou com todas as ${winner.pile.length} cartas.` : 'A partida terminou sem um vencedor único.'}</p>

        <div class="ranking">
          ${ranking.map((p, i) => `
            <div class="rank-row ${i === 0 ? 'first' : ''}">
              <span class="rank-pos">${i + 1}º</span>
              <span class="rank-name">${esc(p.name)}</span>
              <span class="rank-cards">${p.pile.length} cartas</span>
            </div>
          `).join('')}
        </div>

        <div class="log-box">
          <h3>Últimas jogadas</h3>
          <ul>${state.log.slice(0, 8).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
        </div>

        <div class="setup-actions">
          <button class="btn primary" id="playAgain">Jogar de novo</button>
          <button class="btn ghost" id="backHome">Voltar ao início</button>
        </div>
      </section>
    </div>
  `;
  document.getElementById('playAgain').addEventListener('click', () => {
    const names = state.players.map((p) => p.name);
    const flags = state.players.map((p) => !!p.isAI);
    state = createGame(names, data.cards, Math.random, { nitro: state.nitroMode, aiFlags: flags });
    selectedAttr = null;
    pendingNitro = false;
    proceedTurn();
  });
  document.getElementById('backHome').addEventListener('click', () => { clearSavedState(); state = null; render(); });
}

render();
