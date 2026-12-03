// ================== เชื่อมต่อเซิร์ฟเวอร์ ==================
const SERVER_URL = 'https://ware-wolf-online-project.onrender.com';
const onLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
const socket = onLocal ? io() : io(SERVER_URL, { transports: ['websocket', 'polling'] });

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const snd = (name, ...args) => window.Sound && Sound.play(name, ...args);

// ================== ข้อมูลบทบาท ==================
const ROLES = {
  werewolf: { name: 'มนุษย์หมาป่า', en: 'WEREWOLF', emoji: '🐺', icon: '✸', sym: '☾', order: 1, team: 'wolf',
    desc: 'ทุกคืนตื่นมาร่วมกับหมาป่าตัวอื่นเพื่อเลือกเหยื่อ 1 คน กลางวันต้องแนบเนียนเป็นชาวบ้าน',
    abilities: [['กลางคืน', 'ร่วมกับฝูงเลือกเหยื่อ 1 คนเพื่อสังหาร'], ['กลางวัน', 'แฝงตัวเป็นชาวบ้าน อย่าให้ใครจับได้']] },
  villager: { name: 'ชาวบ้าน', en: 'VILLAGER', emoji: '👨‍🌾', icon: '✦', sym: '⌂', order: 0, team: 'village',
    desc: 'ไม่มีพลังพิเศษ แต่มีพลังโหวต! สังเกตพิรุธและช่วยกันหาตัวหมาป่า',
    abilities: [['กลางวัน', 'ไม่มีพลังพิเศษ แต่เสียงโหวตของคุณคืออาวุธ']] },
  seer: { name: 'ผู้หยั่งรู้', en: 'SEER', emoji: '🔮', icon: '✦', sym: '◉', order: 2, team: 'village',
    desc: 'ทุกคืนเลือกส่องผู้เล่น 1 คน เพื่อรู้ว่าเขาเป็นหมาป่าหรือไม่',
    abilities: [['กลางคืน', 'ส่องผู้เล่น 1 คน เพื่อรู้ว่าเป็นหมาป่าหรือไม่']] },
  doctor: { name: 'หมอ', en: 'DOCTOR', emoji: '💉', icon: '✦', sym: '✚', order: 3, team: 'village',
    desc: 'ทุกคืนเลือกปกป้องผู้เล่น 1 คน (เลือกตัวเองได้) จากการถูกหมาป่าฆ่า ห้ามปกป้องคนเดิม 2 คืนติดกัน',
    abilities: [['กลางคืน', 'ปกป้อง 1 คนจากเขี้ยวหมาป่า'], ['ข้อห้าม', 'ห้ามปกป้องคนเดิม 2 คืนติด']] },
  hunter: { name: 'นายพราน', en: 'HUNTER', emoji: '🏹', icon: '✦', sym: '➶', order: 0, team: 'village',
    desc: 'เมื่อคุณตาย (ถูกฆ่าหรือถูกโหวต) คุณยิงผู้เล่นอีก 1 คนให้ตายตามไปได้',
    abilities: [['เมื่อตาย', 'ยิงผู้เล่น 1 คนให้ตายตามไปด้วย']] },
  witch: { name: 'แม่มด', en: 'WITCH', emoji: '🧙‍♀️', icon: '✦', sym: '⚗', order: 4, team: 'village',
    desc: 'มียาชุบชีวิต 1 ขวด (ช่วยเหยื่อของหมาป่า) และยาพิษ 1 ขวด (ฆ่าใครก็ได้) ใช้ได้อย่างละครั้งต่อเกม',
    abilities: [['ยาชุบชีวิต', 'ช่วยเหยื่อของหมาป่าได้ 1 ครั้ง'], ['ยาพิษ', 'สังหารใครก็ได้ 1 ครั้ง']] },
};
const TEAMS = {
  wolf: { name: 'ฝ่ายหมาป่า', icon: '🐺', goal: 'กำจัดชาวบ้านจนจำนวนหมาป่าเท่ากับหรือมากกว่าฝ่ายชาวบ้าน' },
  village: { name: 'ฝ่ายชาวบ้าน', icon: '🏡', goal: 'หาตัวหมาป่าและโหวตกำจัดให้หมด' },
};
const PHASES = {
  roleReveal: ['🃏', 'เปิดไพ่บทบาท'], wolves: ['🐺', 'หมาป่าออกล่า'], seer: ['🔮', 'ผู้หยั่งรู้ตื่น'],
  doctor: ['💉', 'หมอออกตรวจ'], witch: ['🧪', 'แม่มดปรุงยา'], morning: ['🌅', 'รุ่งเช้า'],
  discussion: ['💬', 'ช่วงพูดคุย'], vote: ['🗳️', 'โหวตขับไล่'], voteResult: ['⚖️', 'ผลโหวต'],
  hunter: ['🏹', 'นายพรานเหนี่ยวไก'], hunterResult: ['💥', 'เสียงปืน!'], gameover: ['🏁', 'จบเกม'],
};
const NIGHT = ['roleReveal', 'wolves', 'seer', 'doctor', 'witch'];
const TICK_PHASES = ['wolves', 'seer', 'doctor', 'witch', 'discussion', 'vote', 'hunter'];
const wideMQ = matchMedia('(min-width: 1000px)');

// ================== State ==================
let S = null, endsAtLocal = 0, phaseTotal = 1, lastKey = '', pending = null, poisonMode = false, typeTimer = null;
let lastSec = -1, turnKey = '', unread = 0, chatOpen = false;

let pid = sessionStorage.getItem('ww_pid');
if (!pid) { pid = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem('ww_pid', pid); }
$('nameInput').value = localStorage.getItem('ww_name') || '';
const urlRoom = new URLSearchParams(location.search).get('room');
if (urlRoom) $('codeInput').value = urlRoom.toUpperCase();
Sound.setMode('lobby');

// ================== Helpers ==================
const nameOf = (id) => S?.players.find((p) => p.id === id)?.name || '?';
const crew = (color, cls = '') => `<div class="crew ${cls}" style="--c:${color}"><i class="visor"></i><i class="pack"></i></div>`;
function roleCard(key, cls = '') {
  const r = ROLES[key];
  return `<div class="role-card r-${key} ${cls}"><div class="rc-inner">
    <div class="rc-art"><span class="rc-emoji">${r.emoji}</span><img src="cards/${key}.png" alt="" onerror="this.remove()"></div>
    <div class="rc-ribbon"><div class="rc-flag"><span>${r.icon}</span><b>${r.order}</b></div><div class="rc-vname">${r.en}</div></div>
    <div class="rc-order">${r.sym}</div>
    <div class="rc-text">
      <div class="rc-title">${r.name}</div>
      <div class="rc-desc">${r.abilities.map(([k, v]) => `<p><b>${k}:</b> ${v}</p>`).join('')}</div>
      <div class="rc-foot">${TEAMS[r.team].name}</div>
    </div>
  </div></div>`;
}
function showScreen(id) { document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id)); }
function hideOverlays() { ['roleOverlay', 'announceOverlay', 'gameOverOverlay'].forEach((id) => $(id).classList.add('hidden')); }
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2500); }
function typeText(el, text, speed, done) {
  clearInterval(typeTimer);
  const chars = [...text]; let i = 0; el.textContent = '';
  typeTimer = setInterval(() => {
    el.textContent += chars[i++] || '';
    if (i >= chars.length) { clearInterval(typeTimer); done && done(); }
  }, speed);
}
function wolvesLeft() {
  const total = (S.setup || []).filter((r) => r === 'werewolf').length;
  return total - S.players.filter((p) => !p.alive && p.role === 'werewolf').length;
}

// ================== หน้าแรก / ล็อบบี้ ==================
function getName() {
  const n = $('nameInput').value.trim();
  if (!n) { $('homeError').textContent = 'กรุณาใส่ชื่อก่อน'; return null; }
  localStorage.setItem('ww_name', n);
  return n;
}
function onJoined(res) {
  if (!res || res.error) {
    $('homeError').textContent = res?.error || 'เกิดข้อผิดพลาด';
    sessionStorage.removeItem('ww_room'); showScreen('home'); return;
  }
  sessionStorage.setItem('ww_room', res.code);
  $('homeError').textContent = '';
}
$('createBtn').onclick = () => { const name = getName(); if (name) socket.emit('create', { name, pid }, onJoined); };
$('joinBtn').onclick = () => {
  const name = getName(); const code = $('codeInput').value.trim().toUpperCase();
  if (!name) return;
  if (!code) { $('homeError').textContent = 'กรุณาใส่รหัสห้อง'; return; }
  socket.emit('join', { name, code, pid }, onJoined);
};
$('startBtn').onclick = () => socket.emit('start');
$('leaveBtn').onclick = () => leave();
$('copyBtn').onclick = () => {
  const link = `${location.origin}${location.pathname}?room=${S.code}`;
  navigator.clipboard?.writeText(link).then(() => toast('คัดลอกลิงก์แล้ว ส่งให้เพื่อนได้เลย!'), () => toast(link));
};
function leave() {
  socket.emit('leave'); sessionStorage.removeItem('ww_room');
  S = null; lastKey = ''; hideOverlays(); $('chatLog').innerHTML = ''; setChat(false);
  document.body.className = 'day'; showScreen('home'); Sound.setMode('lobby');
}

socket.on('connect', () => {
  const code = sessionStorage.getItem('ww_room');
  if (code) socket.emit('join', { code, name: localStorage.getItem('ww_name') || '', pid }, onJoined);
});
socket.on('state', (s) => { S = s; endsAtLocal = Date.now() + s.remaining; render(); });
socket.on('toast', toast);
socket.on('chat', addChat);

// ================== Render ==================
function musicFor() {
  if (!S || S.state === 'lobby') return 'lobby';
  switch (S.phase) {
    case 'roleReveal': case 'seer': case 'doctor': case 'witch': return 'night';
    case 'wolves': return 'wolves';
    case 'morning': return S.announce?.dead?.length ? null : 'day';
    case 'discussion': return 'discussion';
    case 'vote': case 'hunter': return 'vote';
    default: return null;
  }
}

function render() {
  if (!S) return;
  if (S.state === 'lobby') {
    if (lastKey) { hideOverlays(); lastKey = ''; sysChat('🔄 กลับสู่ล็อบบี้'); }
    document.body.className = 'day';
    Sound.setMode('lobby');
    showScreen('lobby'); renderLobby(); return;
  }
  showScreen('game');
  const key = S.phase + '|' + S.day;
  if (key !== lastKey) { lastKey = key; phaseTotal = Math.max(S.remaining, 1); onPhaseChange(); }
  document.body.className = (NIGHT.includes(S.phase) ? 'night' : 'day') + ' p-' + S.phase;
  Sound.setMode(musicFor());
  renderTop(); renderInstruction(); renderGrid(); renderPrivate(); renderChatHead(); renderTurn();
  $('chatFab').classList.toggle('hot', S.phase === 'discussion' && !chatOpen);
}

function renderLobby() {
  $('roomCode').textContent = S.code;
  $('playerCount').textContent = S.players.length;
  $('lobbyPlayers').innerHTML = S.players.map((p) => `<div class="lp">${crew(p.color)}
    <span>${p.id === S.hostId ? '👑 ' : ''}${esc(p.name)}${p.id === S.me.id ? ' (คุณ)' : ''}</span></div>`).join('');
  $('setupPreview').innerHTML = S.setup ? S.setup.map((r) => roleCard(r, 'mini')).join('') : '<p class="muted">ต้องมีผู้เล่นอย่างน้อย 4 คน</p>';
  const isHost = S.hostId === S.me.id;
  $('startBtn').style.display = isHost ? '' : 'none';
  $('startBtn').disabled = S.players.length < 4;
  $('waitHost').style.display = isHost ? 'none' : '';
}

function onPhaseChange() {
  pending = null; poisonMode = false; lastSec = -1;
  $('announceOverlay').classList.add('hidden');
  $('gameOverOverlay').classList.add('hidden');
  if (S.phase !== 'roleReveal') $('roleOverlay').classList.add('hidden');
  const a = S.announce;
  switch (S.phase) {
    case 'roleReveal': $('chatLog').innerHTML = ''; sysChat('🎲 เกมเริ่มแล้ว! สุ่มบทบาท...'); showRole(true); break;
    case 'wolves': sysChat(`🌙 ค่ำคืนที่ ${S.day} มาเยือน...`); snd('howl'); break;
    case 'morning': showAnnounce(); snd(a?.dead?.length ? 'death' : 'sunrise'); break;
    case 'discussion': sysChat(`☀️ วันที่ ${S.day} — เริ่มพูดคุย!`); break;
    case 'vote': sysChat('🗳️ เริ่มโหวต!'); break;
    case 'voteResult':
      showAnnounce();
      if (a?.dead?.length) { snd('eject'); if (a.dead[0].role === 'werewolf') setTimeout(() => snd('growl'), 2500); }
      else snd('safe');
      break;
    case 'hunterResult': showAnnounce(); snd('gun'); break;
    case 'gameover': showGameOver(); snd(S.winner === 'wolf' ? 'wolfWin' : 'win'); break;
  }
}

function renderTop() {
  const [icon, title] = PHASES[S.phase] || ['', ''];
  $('phaseIcon').textContent = icon;
  $('phaseTitle').textContent = title;
  const aliveCount = S.players.filter((p) => p.alive).length;
  const dayTxt = S.day ? (NIGHT.includes(S.phase) ? `🌙 คืนที่ ${S.day}` : `☀️ วันที่ ${S.day}`) : 'เตรียมตัว';
  $('dayLabel').textContent = `${dayTxt} • รอดชีวิต ${aliveCount}/${S.players.length} คน`;
}

setInterval(() => {
  if (!S || S.state !== 'playing') { $('timerText').textContent = '-'; $('timerFill').style.width = '0%'; return; }
  const rem = Math.max(0, endsAtLocal - Date.now()), sec = Math.ceil(rem / 1000);
  $('timerText').textContent = sec;
  $('timerFill').style.width = Math.min(100, (rem / phaseTotal) * 100) + '%';
  $('timerBox').classList.toggle('low', rem < 5000 && TICK_PHASES.includes(S.phase));
  if (sec !== lastSec) {
    if (sec > 0 && sec <= 5 && TICK_PHASES.includes(S.phase)) snd('tick');
    lastSec = sec;
  }
}, 200);

// ================== ถึงตาคุณ ==================
function needsAction() {
  if (!S || S.state !== 'playing') return false;
  const me = S.me, r = me.role, P = S.private || {};
  if (S.phase === 'hunter') return S.currentHunter === me.id;
  if (!me.alive) return false;
  switch (S.phase) {
    case 'wolves': return r === 'werewolf' && !(P.wolfVotes || {})[me.id];
    case 'seer': return r === 'seer' && !P.acted;
    case 'doctor': return r === 'doctor' && !P.doctorTarget;
    case 'witch': return r === 'witch' && !P.witchDone;
    case 'vote': return P.myVote == null;
  }
  return false;
}
function renderTurn() {
  const need = needsAction();
  $('turnBanner').classList.toggle('hidden', !need);
  const k = S.phase + '|' + S.day;
  if (need && turnKey !== k) { turnKey = k; snd('turn'); navigator.vibrate?.(200); }
}

// ================== คำแนะนำ + ปุ่ม ==================
function renderInstruction() {
  const me = S.me, r = me.role, P = S.private || {}, ph = S.phase, alive = me.alive;
  const meReady = S.players.find((p) => p.id === me.id)?.ready;
  let t = '', btns = [], sleep = false;
  const zz = (txt) => { sleep = true; return txt; };

  switch (ph) {
    case 'roleReveal': t = '🃏 จำบทบาทของคุณไว้ให้ดี... ค่ำคืนแรกกำลังมาเยือน'; break;
    case 'wolves':
      t = alive && r === 'werewolf'
        ? '🐺 <b>เลือกเหยื่อ</b>ที่จะฆ่าคืนนี้ — หมาป่าทุกตัวควรเลือกคนเดียวกัน (ถ้าไม่ตรงกัน ระบบจะเลือกคนที่ได้เสียงมากที่สุด) คุยกันในแชทหมาป่าได้'
        : zz('ทุกคนหลับตา... มีเสียงหอนดังมาจากชายป่า 🐺'); break;
    case 'seer':
      if (alive && r === 'seer') {
        const res = (P.seerResults || []).find((x) => x.day === S.day);
        t = res ? `🔮 ลูกแก้วเผยว่า... <b>${esc(res.name)}</b> ${res.isWolf ? '<span class="bad">เป็นหมาป่า! 🐺</span>' : '<span class="good">ไม่ใช่หมาป่า ✅</span>'}`
                : '🔮 <b>เลือกผู้เล่น 1 คน</b>ที่ต้องการส่องดูตัวตน';
      } else t = zz('ผู้หยั่งรู้กำลังเพ่งลูกแก้ว...'); break;
    case 'doctor':
      if (alive && r === 'doctor') t = P.doctorTarget ? `🛡️ คืนนี้คุณปกป้อง <b>${esc(nameOf(P.doctorTarget))}</b>` : '💉 <b>เลือกผู้เล่น 1 คน</b>ที่จะปกป้องคืนนี้ (เลือกตัวเองได้ แต่ห้ามซ้ำคนเดิมจากคืนก่อน)';
      else t = zz('หมอกำลังออกตรวจหมู่บ้าน...'); break;
    case 'witch':
      if (alive && r === 'witch') {
        if (P.witchDone) t = '🧪 คุณตัดสินใจแล้ว รอรุ่งเช้า...';
        else {
          t = P.healUsed ? '🧪 (คุณใช้ยาชุบชีวิตไปแล้ว จึงมองไม่เห็นเหยื่อ)' : (P.victim ? `🩸 คืนนี้หมาป่าเลือกฆ่า <b>${esc(nameOf(P.victim))}</b>` : '🌙 คืนนี้หมาป่าไม่ได้ฆ่าใคร');
          if (poisonMode) t += '<br>☠️ <b>แตะเลือกคนที่จะใช้ยาพิษ</b>';
          if (!P.healUsed && P.victim) btns.push(['💚 ใช้ยาชุบชีวิต', 'heal', 'good']);
          if (!P.poisonUsed) btns.push([poisonMode ? '❌ ยกเลิกยาพิษ' : '☠️ ใช้ยาพิษ', 'poison', 'bad']);
          btns.push(['😶 ไม่ทำอะไร', 'skipWitch', 'ghost']);
        }
      } else t = zz('แม่มดกำลังปรุงยา...'); break;
    case 'morning': t = '🐓 ไก่ขัน... ทุกคนตื่นขึ้นมา'; break;
    case 'discussion':
      t = '💬 <b>ถกกันเลย!</b> ใครน่าสงสัย? (ถ้าทุกคนกด "พร้อมโหวต" จะเข้าสู่การโหวตทันที)';
      if (!wideMQ.matches) t += '<br>👉 กดปุ่ม 💬 มุมขวาล่างเพื่อเปิดแชท';
      if (alive && !meReady) btns.push(['✋ พร้อมโหวต', 'ready', 'primary']); break;
    case 'vote':
      if (!alive) t = '👻 ผู้ตายโหวตไม่ได้';
      else if (P.myVote == null) { t = '🗳️ <b>แตะที่ผู้เล่น</b>เพื่อโหวตขับไล่ (เลือกแล้วเปลี่ยนไม่ได้!)'; btns.push(['⏭️ ข้ามโหวต', 'skipVote', 'ghost']); }
      else t = P.myVote === 'skip' ? 'คุณเลือกข้ามโหวต รอคนอื่น...' : `คุณโหวต <b>${esc(nameOf(P.myVote))}</b> แล้ว รอคนอื่น...`; break;
    case 'voteResult': {
      const skips = Object.entries(S.announce?.votes || {}).filter(([, v]) => v === 'skip').map(([k]) => esc(nameOf(k)));
      t = '⚖️ ผลการโหวต' + (skips.length ? ` — ข้ามโหวต: ${skips.join(', ')}` : ''); break;
    }
    case 'hunter':
      t = S.currentHunter === me.id ? '🏹 <b>คุณกำลังจะตาย!</b> เลือกคนที่จะยิงพาไปด้วย' : `🏹 นายพราน <b>${esc(nameOf(S.currentHunter))}</b> กำลังเล็งปืน...`; break;
    case 'hunterResult': t = '💥 ปัง!'; break;
  }

  if (pending) btns = [[`✅ ยืนยัน: ${esc(nameOf(pending))}`, 'confirm', 'primary'], ['ยกเลิก', 'cancel', 'ghost']];
  if (!alive && ph !== 'gameover' && S.currentHunter !== me.id) {
    sleep = false;
    t = '💀 <b>คุณตายแล้ว</b> — ดูเกมต่อได้ และคุยกับผีตัวอื่นได้<br>' + t;
  }
  const box = $('instruction');
  box.className = 'instruction' + (sleep ? ' sleep' : '');
  box.innerHTML = sleep ? `<div class="zzz">😴</div><div>${t}</div>` : t;
  $('actionButtons').innerHTML = btns.map(([label, act, cls]) => `<button class="btn ${cls || ''}" data-act="${act}">${label}</button>`).join('');
}

$('actionButtons').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const act = b.dataset.act;
  snd('click');
  if (act === 'confirm') {
    socket.emit('action', S.phase === 'witch' ? { type: 'poison', target: pending } : { target: pending });
    pending = null; poisonMode = false;
  } else if (act === 'cancel') pending = null;
  else if (act === 'heal') socket.emit('action', { type: 'heal' });
  else if (act === 'poison') poisonMode = !poisonMode;
  else if (act === 'skipWitch' || act === 'skipVote') socket.emit('action', { type: 'skip' });
  else if (act === 'ready') socket.emit('action', { type: 'ready' });
  render();
});

// ================== การ์ดผู้เล่น ==================
function isSelectable(p) {
  if (!p.alive || !S || S.state !== 'playing') return false;
  const me = S.me, r = me.role, P = S.private || {};
  if (S.phase === 'hunter') return S.currentHunter === me.id && p.id !== me.id;
  if (!me.alive) return false;
  switch (S.phase) {
    case 'wolves': return r === 'werewolf' && p.role !== 'werewolf';
    case 'seer': return r === 'seer' && !P.acted && p.id !== me.id;
    case 'doctor': return r === 'doctor' && !P.doctorTarget && p.id !== P.lastDoctorTarget;
    case 'witch': return r === 'witch' && poisonMode && !P.witchDone && p.id !== me.id;
    case 'vote': return P.myVote == null;
  }
  return false;
}

function renderGrid() {
  const P = S.private || {};
  const wolfVotes = P.wolfVotes || {};
  const voteMap = S.phase === 'voteResult' ? (S.announce?.votes || {}) : {};
  $('playerGrid').innerHTML = S.players.map((p) => {
    const sel = isSelectable(p);
    const badges = [];
    if (!p.connected) badges.push('📴 หลุด');
    if (S.phase === 'wolves') {
      const voters = Object.entries(wolfVotes).filter(([, t]) => t === p.id).map(([w]) => esc(nameOf(w)));
      if (voters.length) badges.push(`🐺 ${voters.join(', ')}`);
    }
    if (p.voted) badges.push('✔ โหวตแล้ว');
    if (p.ready) badges.push('✋ พร้อม');
    const votersOnMe = Object.entries(voteMap).filter(([, t]) => t === p.id).map(([v]) => esc(nameOf(v)));
    if (votersOnMe.length) badges.push(`🗳️ ${votersOnMe.length}: ${votersOnMe.join(', ')}`);
    const seen = (P.seerResults || []).filter((x) => x.id === p.id).pop();
    if (seen && p.alive) badges.push(seen.isWolf ? '🔮 หมาป่า!' : '🔮 คนดี');
    if (S.phase === 'doctor' && P.lastDoctorTarget === p.id) badges.push('🛡️ คืนก่อน (ห้ามซ้ำ)');
    if (S.phase === 'doctor' && P.doctorTarget === p.id) badges.push('🛡️ ปกป้อง');
    const roleTag = p.role ? `<div class="prole r-${p.role}">${ROLES[p.role].emoji} ${ROLES[p.role].name}</div>` : '';
    return `<div class="pcard ${p.alive ? '' : 'dead'} ${sel ? 'selectable' : ''} ${pending === p.id ? 'selected' : ''} ${p.id === S.me.id ? 'me' : ''}" data-id="${p.id}">
      ${crew(p.color, p.alive ? '' : 'ghost')}
      <div class="pname">${esc(p.name)}${p.id === S.me.id ? ' (คุณ)' : ''}${p.id === S.hostId ? ' 👑' : ''}</div>
      ${roleTag}
      <div class="badges">${badges.map((b) => `<span>${b}</span>`).join('')}</div>
      ${p.alive ? '' : '<div class="rip">💀</div>'}
    </div>`;
  }).join('');
}

$('playerGrid').addEventListener('click', (e) => {
  const card = e.target.closest('.pcard'); if (!card || !S) return;
  const p = S.players.find((x) => x.id === card.dataset.id);
  if (!p || !isSelectable(p)) return;
  snd('click');
  if (S.phase === 'wolves') { socket.emit('action', { target: p.id }); return; } // หมาป่าเปลี่ยนใจได้
  pending = p.id; render();
});

function renderPrivate() {
  const P = S.private || {}, r = S.me.role, parts = [];
  if (S.state === 'playing') {
    if (r === 'werewolf') {
      const mates = S.players.filter((p) => p.role === 'werewolf' && p.id !== S.me.id);
      parts.push(`🐺 ฝูงหมาป่า: ${mates.length ? mates.map((p) => esc(p.name) + (p.alive ? '' : ' 💀')).join(', ') : 'คุณคือหมาป่าตัวเดียว'}`);
    }
    if (r === 'seer' && P.seerResults?.length)
      parts.push('🔮 บันทึกการส่อง: ' + P.seerResults.map((x) => `คืน ${x.day}: ${esc(x.name)} ${x.isWolf ? '<span class="bad">หมาป่า</span>' : '<span class="good">คนดี</span>'}`).join(' • '));
    if (r === 'witch') parts.push(`🧪 ยาชุบชีวิต: ${P.healUsed ? 'ใช้แล้ว' : 'มี 1 ขวด'} • ☠️ ยาพิษ: ${P.poisonUsed ? 'ใช้แล้ว' : 'มี 1 ขวด'}`);
  }
  $('privateInfo').innerHTML = parts.join('<br>');
}

// ================== Popup บทบาท ==================
function showRole(animate) {
  const r = S?.me.role; if (!r) return;
  const R = ROLES[r], T = TEAMS[R.team];
  $('roleCardBack').innerHTML = roleCard(r, 'big');
  const mates = S.players.filter((p) => p.role === 'werewolf' && p.id !== S.me.id).map((p) => esc(p.name));
  $('roleText').innerHTML = `
    <div class="ri-label">คุณได้เป็น...</div>
    <div class="ri-title">${R.emoji} ${R.name}</div>
    <div class="team-badge t-${R.team}">${T.icon} ${T.name}</div>
    <div class="ri-box"><b>🎯 หน้าที่</b><p>${R.desc}</p></div>
    <div class="ri-box"><b>🏆 เป้าหมาย</b><p>${T.goal}</p></div>
    ${r === 'werewolf' ? `<div class="ri-box wolf"><b>🐺 เพื่อนหมาป่าของคุณ</b><p>${mates.length ? mates.join(', ') : 'คุณคือหมาป่าตัวเดียว'}</p></div>` : ''}`;
  const card = $('flipCard'), info = $('roleInfo');
  $('roleOverlay').classList.remove('hidden');
  $('roleOverlay').scrollTop = 0;
  if (animate) {
    card.classList.remove('flipped'); info.classList.remove('show');
    setTimeout(() => { card.classList.add('flipped'); snd('flip'); }, 700);
    setTimeout(() => { info.classList.add('show'); snd('reveal', R.team); }, 1500);
  } else { card.classList.add('flipped'); info.classList.add('show'); }
}
$('roleOkBtn').onclick = () => $('roleOverlay').classList.add('hidden');
$('myRoleBtn').onclick = () => showRole(false);

// ================== Popup ประกาศ ==================
function showAnnounce() {
  const a = S.announce; if (!a) return;
  let html = '', line = '', sub = '';
  const roleTxt = (d) => `${ROLES[d.role].emoji} ${ROLES[d.role].name}`;
  if (a.type === 'night') {
    if (!a.dead.length) { html = '<div class="sunrise">☀️</div>'; line = 'เช้าแล้ว... เมื่อคืนสงบสุข ไม่มีใครตาย'; }
    else {
      html = '<div class="report">พบศพ!</div><div class="body-row">' + a.dead.map((d) => `<div class="scale2">${crew(d.color, 'dead-body')}</div>`).join('') + '</div>';
      line = a.dead.map((d) => d.name).join(' และ ') + ' ถูกพบเป็นศพ 💀';
      sub = a.dead.map((d) => `${d.name} คือ ${roleTxt(d)}`).join(' • ');
    }
  } else if (a.type === 'vote') {
    if (a.dead.length) {
      const d = a.dead[0];
      html = `<div class="eject"><div class="scale2">${crew(d.color)}</div></div>`;
      line = `${d.name} ถูกโหวตออก...`;
      sub = d.role === 'werewolf' ? `${d.name} คือ 🐺 มนุษย์หมาป่า!` : `${d.name} ไม่ใช่หมาป่า... (เป็น ${roleTxt(d)})`;
    } else {
      html = '<div class="sunrise">⚖️</div>';
      line = { tie: 'คะแนนเสมอ! ไม่มีใครถูกขับไล่', skip: 'ส่วนใหญ่โหวตข้าม ไม่มีใครถูกขับไล่', novote: 'ไม่มีใครโหวต... ไม่มีใครถูกขับไล่' }[a.reason];
    }
  } else if (a.type === 'hunter') {
    const d = a.dead[0];
    html = `<div class="sunrise">🏹💥</div><div class="scale2">${crew(d.color, 'dead-body')}</div>`;
    line = `นายพราน ${a.hunter.name} ยิง ${d.name} ตาย!`;
    sub = `${d.name} คือ ${roleTxt(d)}`;
  }
  $('announceContent').innerHTML = html + `<div class="ann-line" id="annLine"></div><div class="ann-sub" id="annSub"></div>
    <div class="ann-remain">🐺 เหลือหมาป่าอีก ${wolvesLeft()} ตัว</div>`;
  $('announceOverlay').classList.remove('hidden');
  typeText($('annLine'), line, 50, () => { $('annSub').textContent = sub; $('annSub').classList.add('show'); });
}

// ================== จบเกม ==================
function showGameOver() {
  const w = S.winner, isHost = S.hostId === S.me.id;
  $('gameOverContent').innerHTML = `
    <h1 class="win win-${w}">${w === 'wolf' ? '🐺 ฝ่ายหมาป่าชนะ!' : '🏡 ฝ่ายชาวบ้านชนะ!'}</h1>
    <p>${w === 'wolf' ? 'หมาป่ากัดกินหมู่บ้านจนหมดสิ้น...' : 'หมู่บ้านปลอดภัยแล้ว หมาป่าถูกกำจัดหมด!'}</p>
    <div class="final-grid">${S.players.map((p) => `<div class="final ${p.alive ? '' : 'dead'} ${ROLES[p.role].team === w ? 'winner' : ''}">
      ${roleCard(p.role, 'mini')}<div>${esc(p.name)} ${p.alive ? '' : '💀'}</div></div>`).join('')}</div>
    ${isHost ? '<button class="btn primary big" id="restartBtn">🔄 เล่นอีกครั้ง</button>' : '<p class="muted">รอหัวห้องเริ่มรอบใหม่...</p>'}
    <button class="btn ghost small" id="goLeaveBtn">ออกจากห้อง</button>`;
  $('gameOverOverlay').classList.remove('hidden');
  if (isHost) $('restartBtn').onclick = () => socket.emit('restart');
  $('goLeaveBtn').onclick = () => leave();
}

// ================== แชท ==================
function setChat(open) {
  chatOpen = open;
  $('game').classList.toggle('chat-open', open);
  if (open) { unread = 0; updateBadge(); }
  if (S) $('chatFab').classList.toggle('hot', S.phase === 'discussion' && !open);
}
function updateBadge() {
  const b = $('chatBadge');
  b.textContent = unread > 9 ? '9+' : unread;
  b.classList.toggle('hidden', !unread);
}
$('chatFab').onclick = () => setChat(true);
$('chatClose').onclick = () => setChat(false);
$('chatBackdrop').onclick = () => setChat(false);

function chatChannel() {
  if (!S || S.state !== 'playing') return 'all';
  if (!S.me.alive) return 'dead';
  if (NIGHT.includes(S.phase)) return S.me.role === 'werewolf' ? 'wolf' : null;
  return 'all';
}
function renderChatHead() {
  const ch = chatChannel();
  $('chatHead').textContent = { all: '💬 แชทหมู่บ้าน', wolf: '🐺 แชทลับหมาป่า', dead: '👻 แชทคนตาย' }[ch] || '🔇 กลางคืน — ห้ามพูด';
  $('chatInput').disabled = !ch;
  $('chatInput').placeholder = ch ? 'พิมพ์ข้อความ...' : 'รอถึงกลางวัน...';
}
$('chatForm').onsubmit = (e) => {
  e.preventDefault();
  const text = $('chatInput').value.trim();
  if (!text || !chatChannel()) return;
  socket.emit('chat', text); $('chatInput').value = '';
};
function appendChat(el, countUnread) {
  const log = $('chatLog'); log.appendChild(el); log.scrollTop = log.scrollHeight;
  if (countUnread && !wideMQ.matches && !chatOpen) { unread++; updateBadge(); }
}
function addChat(m) {
  const d = document.createElement('div');
  d.className = 'msg ch-' + m.channel;
  const tag = m.channel === 'wolf' ? '🐺 ' : m.channel === 'dead' ? '👻 ' : '';
  d.innerHTML = `${tag}<b style="color:${m.color}">${esc(m.name)}:</b> ${esc(m.text)}`;
  appendChat(d, true);
}
function sysChat(text) { const d = document.createElement('div'); d.className = 'msg sys'; d.textContent = text; appendChat(d, false); }

// ================== ปุ่มเสียง ==================
function syncSoundBtn() { $('soundBtn').textContent = Sound.isMuted() ? '🔇' : '🔊'; }
$('soundBtn').onclick = () => { Sound.toggle(); syncSoundBtn(); };
syncSoundBtn();

// ================== ฉากหลัง: หิ่งห้อย + รูปพื้นหลังจริง (ถ้ามี) ==================
(function decorateScene() {
  const ff = $('fireflies');
  for (let i = 0; i < 18; i++) {
    const f = document.createElement('i');
    f.style.cssText = `left:${Math.random() * 100}%;top:${45 + Math.random() * 50}%;--d:${4 + Math.random() * 6}s;` +
      `--dx:${(Math.random() - .5) * 120}px;--dy:${(Math.random() - .5) * 80}px;animation-delay:${-Math.random() * 8}s`;
    ff.appendChild(f);
  }
  const img = new Image();
  img.onload = () => $('scene').classList.add('photo');
  img.src = 'img/bg.jpg';
})();