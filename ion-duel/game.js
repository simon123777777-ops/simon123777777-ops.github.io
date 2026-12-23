import { REACTIONS } from "./reactions.js";

const app = document.querySelector("#app");
const SELF_HIT = 8;
let audioCtx = null;
let frame = 0;
let flashTimer = 0;
let shakeTimer = 0;
let charge = 0;
let savedMatch = 0;
let muted = false;
let record = { wins: 0, bestCombo: 0 };
let state = { phase: "title", pace: "steady", matchId: 0, deck: REACTIONS, index: 0, log: [] };

function shuffle(list) {
  const next = [...list];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}
function thinkSeconds(pace, index) {
  const floor = pace === "fast" ? 3.2 : 5.2;
  const spread = pace === "fast" ? 1.6 : 2.4;
  return Math.max(2.8, floor + Math.random() * spread - Math.min(index, 8) * 0.1);
}
function opponentDamage() { return 16 + Math.floor(Math.random() * 8); }
function playerDamage(combo, clean) {
  const base = 14 + Math.round(16 * (1 - Math.min(1, Math.max(0, charge))));
  const mult = clean ? 1 + Math.min(combo, 5) * 0.12 : 1;
  return Math.max(12, Math.round(base * mult));
}
function safeCount(value) { return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0; }
function loadStorage() {
  try {
    const saved = JSON.parse(localStorage.getItem("ion-duel-v1") || "{}");
    record = { wins: safeCount(saved.wins), bestCombo: safeCount(saved.bestCombo) };
    muted = typeof saved.muted === "boolean" ? saved.muted : false;
  } catch { /* 存储不可用时仍可正常玩 */ }
}
function saveStorage() {
  try { localStorage.setItem("ion-duel-v1", JSON.stringify({ ...record, muted })); } catch { /* 保持当前页面状态 */ }
}
function unlockAudio() {
  if (!audioCtx) audioCtx = new AudioContext();
  if (audioCtx.state === "suspended") void audioCtx.resume();
}
function tone(freq, dur, type = "triangle", gain = 0.04) {
  if (muted || !audioCtx) return;
  const osc = audioCtx.createOscillator();
  const amp = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  amp.gain.value = gain;
  amp.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
  osc.connect(amp); amp.connect(audioCtx.destination);
  osc.start(); osc.stop(audioCtx.currentTime + dur);
}
function icon(name) {
  const paths = {
    flask: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7 15h10"/>',
    volume: '<path d="M11 5 6 9H2v6h4l5 4V5M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/>',
    mute: '<path d="M11 5 6 9H2v6h4l5 4V5M16 9l5 6M21 9l-5 6"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    play: '<path d="m7 4 13 8-13 8V4"/>',
    restart: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/>',
    home: '<path d="m3 11 9-8 9 8M5 10v10h14V10M9 20v-6h6v6"/>',
    swords: '<path d="m14 4 6-2-2 6-9 9-4-4 9-9ZM4 4l7 7M3 3l4 1-1 4M14 20l7-7M17 15l4 4"/>'
  };
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ""}</svg>`;
}
function header() {
  const canPause = state.phase === "fight" || state.phase === "paused";
  return `<header class="header"><div class="brand">${icon("flask")}<span>离子对决</span></div><div class="header-actions">${canPause ? `<button class="icon-button" data-action="${state.phase === "fight" ? "pause" : "resume"}" aria-label="${state.phase === "fight" ? "暂停对决" : "继续对决"}">${icon(state.phase === "fight" ? "pause" : "play")}</button>` : ""}<button class="icon-button" data-action="mute" aria-label="${muted ? "打开声音" : "关闭声音"}">${icon(muted ? "mute" : "volume")}</button></div></header>`;
}
function titleView() {
  return `<section class="title"><div><p class="eyebrow">${icon("swords")} 21 条，置换 8 · 复分解 13</p><h1>跟对手抢写离子方程式</h1><p class="lead">屏幕给出化学方程式，你和对手同时改写成离子方程式。你先选对，就扣对手的血；对手先写完，就扣你的血。写错会反噬自己。</p></div><div class="pace-grid"><button class="pace ${state.pace === "steady" ? "active" : ""}" data-action="steady">对手手速 · 普通</button><button class="pace ${state.pace === "fast" ? "active" : ""}" data-action="fast">对手手速 · 很快</button></div><button class="primary" data-action="start">开始对决</button><p class="record">本机胜场 ${record.wins} · 最高连击 ${record.bestCombo}</p><p class="hint">空格开始 · 数字键 1–4 作答 · P / Esc 暂停</p></section>`;
}
function bench(side, name, hp, note, float, showCharge = false) {
  return `<article class="bench ${side} ${state.shake === side ? `shake-${side}` : ""}"><div class="bench-head"><h2>${name}</h2><p class="hp-number">${float ? `<span class="float">-${float}</span>` : ""}<span class="text-muted">${hp}</span></p></div><div class="hp-track" role="progressbar" aria-label="${name}血量" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${hp}"><div class="hp-fill" style="width:${hp}%"></div></div><p class="bench-note">${note}</p>${showCharge ? '<div class="charge-track"><div id="charge-fill" class="charge-fill" style="width:0%"></div></div>' : ""}</article>`;
}
function benches() {
  return `<section class="benches">${bench("you", "你", state.youHp, state.combo > 1 ? `${state.combo} 连击` : "抢先写对就攻击", state.flash?.side === "you" ? state.flash.dmg : null)}${bench("them", "对手", state.oppHp, state.phase === "fight" ? "正在写" : "停笔", state.flash?.side === "them" ? state.flash.dmg : null, state.phase === "fight")}</section>`;
}
function pausedView() {
  return `<section class="center-panel" aria-live="polite"><article class="modal">${icon("pause")}<h1>对决已暂停</h1><p>对手的答题进度也停住了，准备好再继续。</p><div class="modal-actions"><button class="primary" data-action="resume">${icon("play")} 继续对决</button><div class="pause-secondary"><button class="secondary" data-action="start">${icon("restart")} 重新开局</button><button class="secondary" data-action="home">${icon("home")} 返回首页</button></div></div></article></section>`;
}
function resultView() {
  const headline = state.result === "you" ? "你赢了" : state.result === "them" ? "对手赢了" : "血量相同";
  const missed = state.log.filter(item => !item.ok);
  return `<section><article class="result-card"><h1>${headline}</h1><p>抢中 ${state.hits} · 被抢 ${state.taken} · 写错 ${state.misses}</p><button class="primary" data-action="start">${icon("restart")} 再来一局</button></article>${missed.length ? `<article class="review"><h2>这局没抢到的</h2><ul>${missed.map(item => `<li><p class="text-muted">${item.title}</p><p>${item.molecular}</p><p class="answer">${item.ionic}</p></li>`).join("")}</ul></article>` : '<p class="hint">这局每一条都是你先写对的。</p>'}</section>`;
}
function fightView() {
  const rx = state.deck[state.index];
  return `<section class="fight"><article class="question"><div class="question-meta"><span>${rx.kind} · ${state.index + 1}/${state.deck.length}</span><span class="desktop-hint">键盘 1–4</span></div><h1>${rx.title}</h1><p class="molecular">${rx.molecular}</p><p class="rule">选出离子方程式。强酸、强碱、可溶盐拆开；沉淀、气体、水、弱酸、氧化物不拆。</p></article>${state.flash ? `<p class="flash ${state.flash.side === "them" ? "good" : "bad"}" aria-live="polite">${state.flash.line}。${rx.ionic}<span>${rx.tip}</span></p>` : ""}<div class="options">${state.options.map((option, i) => { const wrong = state.wrongs.includes(option); const right = state.phase === "flash" && option === rx.ionic; return `<button class="option ${right ? "right" : ""} ${wrong ? "wrong" : ""}" data-option="${i}" ${state.phase !== "fight" || wrong ? "disabled" : ""}><span class="num">${i + 1}</span>${option}</button>`; }).join("")}</div></section>`;
}
function render() {
  let content = state.phase === "title" ? titleView() : benches() + (state.phase === "paused" ? pausedView() : state.phase === "end" ? resultView() : fightView());
  app.innerHTML = `<div class="shell">${header()}${content}</div>`;
  updateCharge();
}
function updateCharge() {
  const bar = document.querySelector("#charge-fill");
  if (bar) bar.style.width = `${Math.round(charge * 100)}%`;
}
function loop(now) {
  if (state.phase !== "fight") return;
  const dt = Math.min(0.05, (now - loop.last) / 1000);
  loop.last = now;
  charge = Math.min(1, charge + dt / state.thinkSec);
  updateCharge();
  if (charge >= 1) { opponent(); return; }
  frame = requestAnimationFrame(loop);
}
function startLoop() {
  cancelAnimationFrame(frame);
  loop.last = performance.now();
  frame = requestAnimationFrame(loop);
}
function freshRound(index) {
  const rx = state.deck[index];
  state.index = index;
  state.wrongs = [];
  state.options = shuffle([rx.ionic, ...rx.traps]);
  state.thinkSec = thinkSeconds(state.pace, index);
  state.flash = null;
  state.shake = null;
  charge = 0;
}
function begin() {
  unlockAudio();
  clearTimeout(flashTimer); clearTimeout(shakeTimer); cancelAnimationFrame(frame);
  const deck = shuffle(REACTIONS);
  state = { phase: "fight", pace: state.pace, matchId: state.matchId + 1, deck, index: 0, youHp: 100, oppHp: 100, combo: 0, bestCombo: 0, hits: 0, taken: 0, misses: 0, log: [] };
  freshRound(0);
  tone(660, 0.08, "square", 0.03);
  render(); startLoop();
}
function scheduleAdvance() {
  clearTimeout(flashTimer);
  flashTimer = setTimeout(advance, 1280);
}
function shake(side) {
  state.shake = side;
  clearTimeout(shakeTimer);
  shakeTimer = setTimeout(() => { state.shake = null; document.querySelector(`.bench.${side}`)?.classList.remove(`shake-${side}`); }, 320);
}
function pick(index) {
  if (state.phase !== "fight") return;
  const text = state.options[index];
  const rx = state.deck[state.index];
  if (!text || state.wrongs.includes(text)) return;
  if (text !== rx.ionic) {
    state.youHp = Math.max(0, state.youHp - SELF_HIT);
    state.misses++; state.combo = 0; state.wrongs.push(text); shake("you");
    tone(150, 0.12, "sawtooth", 0.035);
    if (state.youHp <= 0) {
      state.phase = "flash"; state.result = "them";
      state.flash = { side: "you", dmg: SELF_HIT, line: "写错，血量见底" };
      state.log.push({ title: rx.title, molecular: rx.molecular, ionic: rx.ionic, ok: false });
      cancelAnimationFrame(frame); render(); scheduleAdvance();
    } else render();
    return;
  }
  const clean = state.wrongs.length === 0;
  const dmg = playerDamage(state.combo, clean);
  state.combo++; state.bestCombo = Math.max(state.bestCombo, state.combo); state.hits++;
  state.oppHp = Math.max(0, state.oppHp - dmg);
  state.phase = "flash"; state.result = state.oppHp <= 0 ? "you" : null;
  state.flash = { side: "them", dmg, line: clean && state.combo > 1 ? `${state.combo} 连击` : "抢先写对" };
  state.log.push({ title: rx.title, molecular: rx.molecular, ionic: rx.ionic, ok: true });
  shake("them"); cancelAnimationFrame(frame); tone(520, 0.12); render(); scheduleAdvance();
}
function opponent() {
  if (state.phase !== "fight") return;
  const rx = state.deck[state.index];
  const dmg = opponentDamage();
  state.youHp = Math.max(0, state.youHp - dmg); state.combo = 0; state.taken++;
  state.phase = "flash"; state.result = state.youHp <= 0 ? "them" : null;
  state.flash = { side: "you", dmg, line: "对手先写完" };
  state.log.push({ title: rx.title, molecular: rx.molecular, ionic: rx.ionic, ok: false });
  shake("you"); tone(180, 0.16, "sawtooth"); render(); scheduleAdvance();
}
function advance() {
  if (state.phase !== "flash") return;
  if (state.youHp <= 0 || state.oppHp <= 0 || state.index + 1 >= state.deck.length) {
    state.phase = "end";
    state.result = state.youHp === state.oppHp ? "draw" : state.youHp > state.oppHp ? "you" : "them";
    if (savedMatch !== state.matchId) {
      savedMatch = state.matchId;
      record = { wins: record.wins + (state.result === "you" ? 1 : 0), bestCombo: Math.max(record.bestCombo, state.bestCombo) };
      saveStorage();
    }
    render(); return;
  }
  freshRound(state.index + 1); state.phase = "fight"; render(); startLoop();
}
function pause() { if (state.phase === "fight") { state.phase = "paused"; cancelAnimationFrame(frame); render(); } }
function resume() { if (state.phase === "paused") { state.phase = "fight"; render(); startLoop(); } }
function home() {
  clearTimeout(flashTimer); clearTimeout(shakeTimer); cancelAnimationFrame(frame);
  state = { phase: "title", pace: state.pace, matchId: state.matchId, deck: REACTIONS, index: 0, log: [] };
  render();
}
app.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.option !== undefined) { pick(Number(button.dataset.option)); return; }
  const action = button.dataset.action;
  if (action === "start") begin();
  else if (action === "pause") pause();
  else if (action === "resume") resume();
  else if (action === "home") home();
  else if (action === "steady" || action === "fast") { if (state.phase === "title") { state.pace = action; render(); } }
  else if (action === "mute") { muted = !muted; saveStorage(); if (!muted) { unlockAudio(); tone(440, 0.06, "square", 0.03); } render(); }
});
window.addEventListener("keydown", event => {
  if (event.repeat) return;
  if ((state.phase === "title" || state.phase === "end") && event.code === "Space") { event.preventDefault(); begin(); return; }
  if (state.phase === "paused" && (event.key === "Escape" || event.key.toLowerCase() === "p" || event.code === "Space")) { event.preventDefault(); resume(); return; }
  if (state.phase !== "fight") return;
  if (event.key === "Escape" || event.key.toLowerCase() === "p") { event.preventDefault(); pause(); return; }
  const n = Number(event.key);
  if (n >= 1 && n <= 4) pick(n - 1);
});
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
loadStorage(); render();
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", () => { void navigator.serviceWorker.register("./sw.js").catch(() => {}); });
}
