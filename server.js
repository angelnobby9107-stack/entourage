// Oasis Imperium game server: static files + WebSocket rooms. One dependency: ws.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const HOST_KEY = process.env.HOST_KEY || '';
if (!HOST_KEY) { console.error('Missing HOST_KEY environment variable (the host password).'); process.exit(1); }

const PUB = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' };

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/healthz') { res.end('ok'); return; }
  const rel = path.normalize(u.pathname === '/' ? '/index.html' : u.pathname);
  const fp = path.join(PUB, rel);
  if (!fp.startsWith(PUB)) { res.writeHead(403).end(); return; }
  fs.readFile(fp, (err, data) => {
    if (err) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(fp)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(data);
  });
});

const okKey = k => { const a = Buffer.from(String(k || '')), b = Buffer.from(HOST_KEY); return a.length === b.length && crypto.timingSafeEqual(a, b); };
const rooms = new Map(); // code -> { state, answers, clients:Set, seen }
const newCode = () => { let c; do { c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[crypto.randomInt(24)]).join(''); } while (rooms.has(c)); return c; };
const tx = (ws, m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
// Players only ever receive their own score/result; the host receives everything.
const stamped = (r, ws) => {
  if (!r.state) return null;
  const s = { ...r.state, _now: Date.now() };
  if (ws && ws.role === 'team') {
    const k = ws.team, st = r.state;
    s.sc = k && st.sc && st.sc[k] !== undefined ? { [k]: st.sc[k] } : {};
    s.res = k && st.res && st.res[k] ? { [k]: st.res[k] } : {};
    s.vz = '';
  }
  return s;
};

const PROVIDER = process.env.AI_PROVIDER || (process.env.GEMINI_API_KEY ? 'gemini' : process.env.GROQ_API_KEY ? 'groq' : process.env.ANTHROPIC_API_KEY ? 'anthropic' : '');
async function post(url, headers, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && (j.error.message || j.error)) || 'AI request failed (' + r.status + ')');
  return j;
}
async function askAI(prompt) {
  if (PROVIDER === 'gemini') { // Google AI Studio free tier
    const j = await post('https://generativelanguage.googleapis.com/v1beta/models/' + (process.env.GEMINI_MODEL || 'gemini-flash-latest') + ':generateContent',
      { 'x-goog-api-key': process.env.GEMINI_API_KEY }, { contents: [{ parts: [{ text: prompt }] }] });
    return ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || []).map(p => p.text || '').join('');
  }
  if (PROVIDER === 'groq') { // Groq free tier (OpenAI-compatible)
    const j = await post('https://api.groq.com/openai/v1/chat/completions', { authorization: 'Bearer ' + process.env.GROQ_API_KEY },
      { model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile', max_tokens: 800, messages: [{ role: 'user', content: prompt }] });
    return j.choices[0].message.content;
  }
  const j = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    { model: process.env.CLAUDE_MODEL || 'claude-haiku-5-5', max_tokens: 800, messages: [{ role: 'user', content: prompt }] });
  return (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
}

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
wss.on('connection', ws => {
  ws.alive = true; ws.fails = 0;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', async raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }

    if (m.t === 'hello') {
      let code = String(m.room || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      if (m.role === 'host') {
        if (!okKey(m.key)) { if (++ws.fails >= 5) ws.close(); return tx(ws, { t: 'err', msg: 'Wrong host key', fatal: true }); }
        if (!rooms.has(code)) { if (code.length !== 4 || m.create) code = newCode(); rooms.set(code, { state: null, answers: {}, clients: new Set(), seen: Date.now() }); }
        ws.role = 'host';
      } else {
        if (!rooms.has(code)) return tx(ws, { t: 'err', msg: 'Room not found. Check the code with your host.', fatal: true });
        ws.role = 'team';
      }
      const r = rooms.get(code);
      if (r.clients.size >= 300) return tx(ws, { t: 'err', msg: 'Room is full', fatal: true });
      if (ws.r) ws.r.clients.delete(ws);
      ws.r = r; r.clients.add(ws); r.seen = Date.now();
      tx(ws, { t: 'hello_ok', room: code, role: ws.role });
      tx(ws, { t: 'state', value: stamped(r, ws) });
      if (ws.role === 'host') tx(ws, { t: 'answers', all: r.answers });
      return;
    }

    const r = ws.r; if (!r) return tx(ws, { t: 'err', msg: 'Not joined' });
    r.seen = Date.now();

    if (m.t === 'iam') { // a player tells the server which team they are, so they only get their own score
      if (ws.role === 'team' && !ws.sent && (m.team === null || /^t\d{1,2}$/.test(String(m.team)))) { ws.team = m.team || undefined; tx(ws, { t: 'state', value: stamped(r, ws) }); }
      return;
    }

    if (m.t === 'set') {
      if (m.path === 'game/state') {
        if (ws.role !== 'host') return tx(ws, { t: 'err', msg: 'Only the host can change the game' });
        const v = m.value; if (!v || typeof v !== 'object' || JSON.stringify(v).length > 20000) return;
        delete v._now;
        const prev = r.state;
        r.state = { ...v, _vts: !prev || prev.v !== v.v ? Date.now() : prev._vts };
        for (const c of r.clients) tx(c, { t: 'state', value: stamped(r, c) });
      } else if (/^answers\/t\d{1,2}$/.test(String(m.path))) {
        const id = m.path.slice(8);
        if (ws.role === 'team') { if (ws.team && ws.team !== id) return tx(ws, { t: 'err', msg: 'That is not your team' }); ws.team = id; ws.sent = true; }
        if (!m.value || typeof m.value !== 'object' || JSON.stringify(m.value).length > 2000) return;
        r.answers[id] = m.value;
        for (const c of r.clients) if (c.role === 'host') tx(c, { t: 'ans', id, value: m.value }); // answers go to the host only
      }
      return;
    }

    if (m.t === 'ai') {
      if (ws.role !== 'host') return;
      if (!PROVIDER) return tx(ws, { t: 'ai_res', id: m.id, error: 'No AI key set on the server (free options: GEMINI_API_KEY or GROQ_API_KEY)' });
      try { tx(ws, { t: 'ai_res', id: m.id, text: await askAI(String(m.prompt || '').slice(0, 8000)) }); }
      catch (e) { tx(ws, { t: 'ai_res', id: m.id, error: String(e.message || e) }); }
    }
  });
  ws.on('close', () => { if (ws.r) ws.r.clients.delete(ws); });
});

setInterval(() => { // keep connections alive through Render's proxy, drop dead ones
  for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); }
  for (const [c, r] of rooms) if (!r.clients.size && Date.now() - r.seen > 12 * 3600e3) rooms.delete(c);
}, 25000);

server.listen(PORT, () => console.log('Oasis Imperium listening on ' + PORT));
