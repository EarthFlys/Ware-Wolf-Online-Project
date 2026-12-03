const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: ['https://projectwarewolfonline.vercel.app', 'http://localhost:3000'],
    methods: ['GET', 'POST'],
  },
});

app.use(express.static(path.join(__dirname, 'public')));

// ================== ตั้งค่าเกม ==================
const MIN_PLAYERS = 4;
const MAX_PLAYERS = 10;
const TIME = { // วินาที
  roleReveal: 10, wolves: 30, seer: 20, doctor: 20, witch: 20,
  morning: 8, discussion: 60, vote: 20, voteResult: 8, hunter: 15, hunterResult: 6,
};
const NIGHT_STEPS = [
  { phase: 'wolves', role: 'werewolf' },
  { phase: 'seer', role: 'seer' },
  { phase: 'doctor', role: 'doctor' },
  { phase: 'witch', role: 'witch' },
];
const NIGHT_PHASES = ['roleReveal', 'wolves', 'seer', 'doctor', 'witch'];
const DAY_CHAT_PHASES = ['morning', 'discussion', 'vote', 'voteResult', 'hunter', 'hunterResult'];

// บทบาทตามจำนวนผู้เล่น
const SETUPS = {
  4: ['werewolf', 'seer', 'doctor', 'villager'],
  5: ['werewolf', 'seer', 'doctor', 'villager', 'villager'],
  6: ['werewolf', 'werewolf', 'seer', 'doctor', 'villager', 'villager'],
  7: ['werewolf', 'werewolf', 'seer', 'doctor', 'hunter', 'villager', 'villager'],
  8: ['werewolf', 'werewolf', 'seer', 'doctor', 'hunter', 'witch', 'villager', 'villager'],
  9: ['werewolf', 'werewolf', 'werewolf', 'seer', 'doctor', 'hunter', 'witch', 'villager', 'villager'],
  10: ['werewolf', 'werewolf', 'werewolf', 'seer', 'doctor', 'hunter', 'witch', 'villager', 'villager', 'villager'],
};
const COLORS = ['#e74c3c', '#3498db', '#2ecc71', '#f1c40f', '#9b59b6', '#e67e22', '#1abc9c', '#ff69b4', '#ecf0f1', '#8b5a2b'];

const rooms = {};

// ================== Utils ==================
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const alive = (room) => room.players.filter((p) => p.alive);
const byId = (room, id) => room.players.find((p) => p.id === id);
const isWolf = (p) => p && p.role === 'werewolf';
const cleanName = (n) => String(n || '').trim().slice(0, 12);
const getRoom = (socket) => rooms[socket.data?.code];

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do { c = Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join(''); } while (rooms[c]);
  return c;
}

function emitTo(p, ev, data) { if (p.connected && p.socketId) io.to(p.socketId).emit(ev, data); }
function broadcast(room) { room.players.forEach((p) => emitTo(p, 'state', viewFor(room, p))); }

// ================== ข้อมูลที่ผู้เล่นแต่ละคนเห็น (ซ่อนความลับ) ==================
function viewFor(room, me) {
  const ended = room.state === 'ended';
  const inGame = room.state !== 'lobby';
  const meWolf = inGame && isWolf(me);
  const v = {
    code: room.code, hostId: room.hostId, state: room.state, phase: room.phase, day: room.day,
    remaining: room.endsAt ? Math.max(0, room.endsAt - Date.now()) : 0,
    setup: SETUPS[room.players.length] || null,
    announce: room.announce, winner: room.winner, currentHunter: room.currentHunter || null,
    me: { id: me.id, role: inGame ? me.role : null, alive: me.alive },
    players: room.players.map((p) => ({
      id: p.id, name: p.name, color: p.color, alive: p.alive, connected: p.connected,
      role: inGame && (ended || p.id === me.id || !p.alive || (meWolf && isWolf(p))) ? p.role : null,
      voted: room.phase === 'vote' && room.votes[p.id] !== undefined,
      ready: room.phase === 'discussion' && room.ready.has(p.id),
    })),
    private: {},
  };
  if (room.state === 'playing') {
    const n = room.night || {};
    const P = v.private;
    if (meWolf) P.wolfVotes = n.wolfVotes || {};
    if (me.role === 'seer') { P.seerResults = room.seerResults; P.acted = !!n.seerTarget; }
    if (me.role === 'doctor') { P.lastDoctorTarget = room.lastDoctorTarget; P.doctorTarget = n.doctorTarget || null; }
    if (me.role === 'witch') {
      P.healUsed = room.witchHealUsed; P.poisonUsed = room.witchPoisonUsed; P.witchDone = !!n.witchAction;
      if (room.phase === 'witch' && !room.witchHealUsed) P.victim = n.wolfTarget || null;
    }
    if (room.phase === 'vote') P.myVote = room.votes[me.id] ?? null;
  }
  return v;
}

// ================== ระบบ Phase ==================
function setPhase(room, phase, seconds, onEnd) {
  clearTimeout(room.timer);
  room.phase = phase;
  room.endingSoon = false;
  const token = ++room.phaseToken;
  room.endsAt = Date.now() + seconds * 1000;
  room.onEnd = () => {
    if (room.phaseToken !== token || room.state !== 'playing') return;
    room.phaseToken++;
    clearTimeout(room.timer);
    onEnd();
  };
  room.timer = setTimeout(room.onEnd, seconds * 1000);
  broadcast(room);
}

function endPhaseEarly(room, delay = 1000) {
  if (room.endingSoon) return;
  room.endingSoon = true;
  clearTimeout(room.timer);
  room.endsAt = Date.now() + delay;
  room.timer = setTimeout(room.onEnd, delay);
  broadcast(room);
}

function startGame(room) {
  const roles = shuffle([...SETUPS[room.players.length]]);
  room.players.forEach((p, i) => { p.role = roles[i]; p.alive = true; });
  Object.assign(room, {
    state: 'playing', day: 0, night: null, votes: {}, ready: new Set(),
    lastDoctorTarget: null, witchHealUsed: false, witchPoisonUsed: false,
    seerResults: [], announce: null, winner: null, hunterQueue: [], currentHunter: null,
  });
  setPhase(room, 'roleReveal', TIME.roleReveal, () => startNight(room));
}

function startNight(room) {
  room.day++;
  room.announce = null;
  room.night = { wolfVotes: {}, seerTarget: null, doctorTarget: null, witchAction: null, wolfTarget: undefined };
  runNightStep(room, 0);
}

function runNightStep(room, i) {
  if (i >= NIGHT_STEPS.length) return resolveNight(room);
  const step = NIGHT_STEPS[i];
  if (!room.players.some((p) => p.role === step.role)) return runNightStep(room, i + 1);
  if (step.phase === 'witch') room.night.wolfTarget = computeWolfTarget(room);
  const holders = room.players.filter((p) => p.alive && p.role === step.role);
  // ถ้าคนถือบทบาทตายแล้ว ยังรอสุ่มเวลาไว้ เพื่อไม่ให้คนอื่นรู้
  const secs = holders.length ? TIME[step.phase] : 4 + Math.floor(Math.random() * 5);
  setPhase(room, step.phase, secs, () => runNightStep(room, i + 1));
}

function computeWolfTarget(room) {
  const tally = {};
  alive(room).filter(isWolf).forEach((w) => {
    const t = room.night.wolfVotes[w.id];
    if (t && byId(room, t)?.alive) tally[t] = (tally[t] || 0) + 1;
  });
  const entries = Object.entries(tally);
  if (!entries.length) return null;
  const max = Math.max(...entries.map((e) => e[1]));
  const top = entries.filter((e) => e[1] === max).map((e) => e[0]);
  return top[Math.floor(Math.random() * top.length)];
}

function resolveNight(room) {
  const n = room.night;
  const wolfTarget = n.wolfTarget !== undefined ? n.wolfTarget : computeWolfTarget(room);
  const deaths = new Set();
  const healed = n.witchAction?.type === 'heal';
  if (wolfTarget && wolfTarget !== n.doctorTarget && !healed) deaths.add(wolfTarget);
  if (n.witchAction?.type === 'poison') deaths.add(n.witchAction.target);
  room.lastDoctorTarget = n.doctorTarget;
  const dead = killPlayers(room, [...deaths]);
  room.announce = { type: 'night', dead };
  setPhase(room, 'morning', TIME.morning, () => afterDeaths(room, () => startDiscussion(room)));
}

function killPlayers(room, ids) {
  const out = [];
  ids.forEach((id) => {
    const p = byId(room, id);
    if (p && p.alive) {
      p.alive = false;
      out.push({ id: p.id, name: p.name, role: p.role, color: p.color });
      if (p.role === 'hunter') room.hunterQueue.push(p.id);
    }
  });
  return out;
}

// จัดการนายพรานก่อน แล้วค่อยเช็กว่ามีฝ่ายชนะหรือยัง
function afterDeaths(room, next) {
  if (room.hunterQueue.length) {
    const hid = room.hunterQueue.shift();
    room.currentHunter = hid;
    room.hunterTarget = null;
    setPhase(room, 'hunter', TIME.hunter, () => {
      const shooter = byId(room, hid);
      room.currentHunter = null;
      if (room.hunterTarget) {
        const dead = killPlayers(room, [room.hunterTarget]);
        room.announce = { type: 'hunter', hunter: { name: shooter.name, color: shooter.color }, dead };
        setPhase(room, 'hunterResult', TIME.hunterResult, () => afterDeaths(room, next));
      } else afterDeaths(room, next);
    });
    return;
  }
  if (checkWin(room)) return;
  next();
}

function checkWin(room) {
  const a = alive(room);
  const w = a.filter(isWolf).length;
  const v = a.length - w;
  let winner = null;
  if (w === 0) winner = 'village';
  else if (w >= v) winner = 'wolf';
  if (!winner) return false;
  clearTimeout(room.timer);
  Object.assign(room, { state: 'ended', phase: 'gameover', winner, endsAt: null, onEnd: null, currentHunter: null });
  broadcast(room);
  return true;
}

function startDiscussion(room) {
  room.announce = null;
  room.ready = new Set();
  setPhase(room, 'discussion', TIME.discussion, () => startVote(room));
}

function startVote(room) {
  room.votes = {};
  setPhase(room, 'vote', TIME.vote, () => resolveVote(room));
}

function resolveVote(room) {
  const tally = {};
  Object.values(room.votes).forEach((t) => { tally[t] = (tally[t] || 0) + 1; });
  let max = 0, top = [];
  for (const [t, c] of Object.entries(tally)) {
    if (c > max) { max = c; top = [t]; } else if (c === max) top.push(t);
  }
  let dead = [], reason = null;
  if (top.length === 1 && top[0] !== 'skip') dead = killPlayers(room, [top[0]]);
  else reason = max === 0 ? 'novote' : top.length > 1 ? 'tie' : 'skip';
  room.announce = { type: 'vote', dead, reason, tally, votes: { ...room.votes } };
  setPhase(room, 'voteResult', TIME.voteResult, () => afterDeaths(room, () => startNight(room)));
}

// ================== ห้อง ==================
function addPlayer(room, pid, name, socketId) {
  const used = room.players.map((p) => p.color);
  const p = { id: pid, name, color: COLORS.find((c) => !used.includes(c)), socketId, connected: true, role: null, alive: true };
  room.players.push(p);
  return p;
}

function leaveRoom(socket) {
  const { code, pid } = socket.data || {};
  socket.data = {};
  const room = rooms[code];
  if (!room) return;
  const p = byId(room, pid);
  if (!p || p.socketId !== socket.id) return;
  if (room.state === 'lobby') room.players = room.players.filter((x) => x !== p);
  else { p.connected = false; p.socketId = null; }

  const online = room.players.filter((x) => x.connected);
  if (!online.length) {
    setTimeout(() => {
      const r = rooms[code];
      if (r && !r.players.some((x) => x.connected)) { clearTimeout(r.timer); delete rooms[code]; }
    }, 60000);
    return;
  }
  if (!online.some((x) => x.id === room.hostId)) room.hostId = online[0].id;
  broadcast(room);
}

// ================== Socket ==================
io.on('connection', (socket) => {
  socket.data = {};

  socket.on('create', ({ name, pid } = {}, cb) => {
    if (typeof cb !== 'function') return;
    name = cleanName(name); pid = String(pid || '').slice(0, 64);
    if (!name || !pid) return cb({ error: 'กรุณาใส่ชื่อ' });
    if (socket.data.code) leaveRoom(socket);
    const code = makeCode();
    const room = rooms[code] = {
      code, hostId: pid, players: [], state: 'lobby', phase: null, day: 0, phaseToken: 0,
      votes: {}, ready: new Set(), announce: null, winner: null,
    };
    addPlayer(room, pid, name, socket.id);
    socket.data = { code, pid };
    cb({ ok: true, code });
    broadcast(room);
  });

  socket.on('join', ({ code, name, pid } = {}, cb) => {
    if (typeof cb !== 'function') return;
    code = String(code || '').toUpperCase().trim(); name = cleanName(name); pid = String(pid || '').slice(0, 64);
    const room = rooms[code];
    if (!room) return cb({ error: 'ไม่พบห้องนี้' });
    if (socket.data.code && socket.data.code !== code) leaveRoom(socket);
    let p = byId(room, pid);
    if (p) { p.socketId = socket.id; p.connected = true; } // กลับเข้าห้องเดิม (เช่น รีเฟรช)
    else {
      if (!name) return cb({ error: 'กรุณาใส่ชื่อ' });
      if (room.state !== 'lobby') return cb({ error: 'เกมในห้องนี้เริ่มไปแล้ว' });
      if (room.players.length >= MAX_PLAYERS) return cb({ error: 'ห้องเต็มแล้ว (สูงสุด 10 คน)' });
      if (room.players.some((x) => x.name === name)) return cb({ error: 'มีคนใช้ชื่อนี้ในห้องแล้ว' });
      p = addPlayer(room, pid, name, socket.id);
    }
    if (!room.players.some((x) => x.id === room.hostId && x.connected)) room.hostId = p.id;
    socket.data = { code, pid };
    cb({ ok: true, code });
    broadcast(room);
  });

  socket.on('start', () => {
    const room = getRoom(socket);
    if (!room || room.hostId !== socket.data.pid || room.state !== 'lobby') return;
    if (room.players.length < MIN_PLAYERS) return socket.emit('toast', `ต้องมีผู้เล่นอย่างน้อย ${MIN_PLAYERS} คน`);
    startGame(room);
  });

  socket.on('action', (d = {}) => {
    const room = getRoom(socket);
    if (!room || room.state !== 'playing' || room.endingSoon) return;
    const me = byId(room, socket.data.pid);
    if (!me) return;
    const t = d.target ? byId(room, d.target) : null;
    const n = room.night;

    switch (room.phase) {
      case 'wolves': {
        if (!me.alive || !isWolf(me) || !t || !t.alive || isWolf(t)) return;
        n.wolfVotes[me.id] = t.id;
        const wolves = alive(room).filter(isWolf);
        const agreed = wolves.every((w) => n.wolfVotes[w.id] === t.id);
        if (agreed) endPhaseEarly(room, 1500); else broadcast(room);
        break;
      }
      case 'seer':
        if (!me.alive || me.role !== 'seer' || n.seerTarget || !t || !t.alive || t.id === me.id) return;
        n.seerTarget = t.id;
        room.seerResults.push({ day: room.day, id: t.id, name: t.name, isWolf: isWolf(t) });
        endPhaseEarly(room, 3500);
        break;
      case 'doctor':
        if (!me.alive || me.role !== 'doctor' || n.doctorTarget || !t || !t.alive || t.id === room.lastDoctorTarget) return;
        n.doctorTarget = t.id;
        endPhaseEarly(room, 1500);
        break;
      case 'witch':
        if (!me.alive || me.role !== 'witch' || n.witchAction) return;
        if (d.type === 'heal') {
          if (room.witchHealUsed || !n.wolfTarget) return;
          room.witchHealUsed = true; n.witchAction = { type: 'heal' };
        } else if (d.type === 'poison') {
          if (room.witchPoisonUsed || !t || !t.alive || t.id === me.id) return;
          room.witchPoisonUsed = true; n.witchAction = { type: 'poison', target: t.id };
        } else n.witchAction = { type: 'skip' };
        endPhaseEarly(room, 1500);
        break;
      case 'discussion':
        if (!me.alive || d.type !== 'ready') return;
        room.ready.add(me.id);
        if (alive(room).every((p) => room.ready.has(p.id))) endPhaseEarly(room, 1000); else broadcast(room);
        break;
      case 'vote':
        if (!me.alive || room.votes[me.id] !== undefined) return;
        if (d.type === 'skip') room.votes[me.id] = 'skip';
        else { if (!t || !t.alive) return; room.votes[me.id] = t.id; }
        if (alive(room).every((p) => room.votes[p.id] !== undefined)) endPhaseEarly(room, 1000); else broadcast(room);
        break;
      case 'hunter':
        if (me.id !== room.currentHunter || room.hunterTarget || !t || !t.alive || t.id === me.id) return;
        room.hunterTarget = t.id;
        endPhaseEarly(room, 500);
        break;
    }
  });

  socket.on('chat', (raw) => {
    const room = getRoom(socket);
    if (!room) return;
    const me = byId(room, socket.data.pid);
    const text = String(raw || '').trim().slice(0, 200);
    if (!me || !text) return;
    const msg = { name: me.name, color: me.color, text };
    if (room.state !== 'playing') { msg.channel = 'all'; room.players.forEach((p) => emitTo(p, 'chat', msg)); return; }
    if (!me.alive) { msg.channel = 'dead'; room.players.filter((p) => !p.alive).forEach((p) => emitTo(p, 'chat', msg)); return; }
    if (NIGHT_PHASES.includes(room.phase)) {
      if (!isWolf(me)) return;
      msg.channel = 'wolf'; room.players.filter(isWolf).forEach((p) => emitTo(p, 'chat', msg)); return;
    }
    if (DAY_CHAT_PHASES.includes(room.phase)) { msg.channel = 'all'; room.players.forEach((p) => emitTo(p, 'chat', msg)); }
  });

  socket.on('restart', () => {
    const room = getRoom(socket);
    if (!room || room.hostId !== socket.data.pid || room.state !== 'ended') return;
    room.players = room.players.filter((p) => p.connected);
    room.players.forEach((p) => { p.role = null; p.alive = true; });
    Object.assign(room, { state: 'lobby', phase: null, winner: null, announce: null, endsAt: null, day: 0 });
    broadcast(room);
  });

  socket.on('leave', () => leaveRoom(socket));
  socket.on('disconnect', () => leaveRoom(socket));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`🐺 Werewolf server running at http://localhost:${PORT}`));