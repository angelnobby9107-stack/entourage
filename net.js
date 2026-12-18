// Browser networking layer: provides window.claude.use('db' | 'sample') over WebSocket,
// plus the "join / host a game" screen. The game code itself is unchanged.
(function () {
  const SS = sessionStorage;
  let ws, me = null, joined = false, role = '', room = '', key = '', open = false, tries = 0, create = false, lastGood = null, ansAll = {}, aiN = 0;
  const subs = { state: [], ans: [] }, queue = new Map(), aiW = {};
  let resolveReady; const ready = new Promise(r => (resolveReady = r));
  const snap = v => ({ id: 'state', exists: !!v, data: () => v });
  const coll = () => ({ docs: Object.keys(ansAll).map(id => ({ id, exists: true, data: () => ansAll[id] })) });
  const tx = m => { if (open) { ws.send(JSON.stringify(m)); return true; } return false; };
  const say = m => (window.toast ? window.toast(m) : console.log(m));
  const $ = s => document.querySelector(s);

  function connect() {
    ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    ws.onopen = () => { open = true; tries = 0; if (role) tx({ t: 'hello', role, room, key, create }); };
    ws.onclose = () => { open = false; if (role) setTimeout(connect, Math.min(8000, 800 * ++tries)); };
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.t === 'hello_ok') {
        room = m.room; create = false; joined = true;
        SS.setItem('oi', JSON.stringify({ role, room, key: role === 'host' ? key : '' }));
        showBadge(); $('#gate').style.display = 'none'; resolveReady();
        if (role === 'host' && location.hash !== '#host') location.hash = 'host';
        if (role === 'team' && location.hash === '#host') location.hash = '';
        queue.forEach((v, p) => tx({ t: 'set', path: p, value: v })); queue.clear();
        if (me) tx({ t: 'iam', team: me });
        if (typeof route === 'function') route();
        if (role === 'host') startMusic();
      } else if (m.t === 'state') {
        if (m.value) lastGood = m.value;
        else if (role === 'host' && lastGood) { const v = { ...lastGood }; delete v._now; tx({ t: 'set', path: 'game/state', value: v }); return; }
        subs.state.forEach(cb => cb(snap(m.value)));
      } else if (m.t === 'answers') { ansAll = m.all || {}; subs.ans.forEach(cb => cb(coll())); }
      else if (m.t === 'ans') { ansAll[m.id] = m.value; subs.ans.forEach(cb => cb(coll())); }
      else if (m.t === 'ai_res') { const w = aiW[m.id]; if (w) { delete aiW[m.id]; m.error ? w.rej(new Error(m.error)) : w.res(m.text); } }
      else if (m.t === 'err') {
        if (m.fatal && joined && role === 'team') { if ($('#rb')) $('#rb').textContent = 'Room ' + room + ' \u00b7 reconnecting\u2026'; setTimeout(() => tx({ t: 'hello', role, room, key, create: false }), 2000); return; }
        say(m.msg);
        if (m.fatal) { role = ''; SS.removeItem('oi'); $('#gate').style.display = 'flex'; $('#ge').textContent = m.msg; }
      }
    };
  }

  const db = {
    doc: p => ({
      set: v => { if (!tx({ t: 'set', path: p, value: v })) queue.set(p, v); return Promise.resolve(); },
      onSnapshot: cb => { if (p === 'game/state') subs.state.push(cb); return () => {}; },
    }),
    collection: p => ({ onSnapshot: cb => { subs.ans.push(cb); cb(coll()); return () => {}; } }),
  };
  const ask = p => new Promise((res, rej) => {
    const id = ++aiN; aiW[id] = { res, rej };
    if (!tx({ t: 'ai', id, prompt: p })) return rej(new Error('Offline'));
    setTimeout(() => { if (aiW[id]) { delete aiW[id]; rej(new Error('The AI took too long')); } }, 60000);
  });
  const sample = async p => ({ text: await ask(p) });
  sample.json = async p => { const t = await ask(p); const a = t.search(/[\[{]/), b = Math.max(t.lastIndexOf(']'), t.lastIndexOf('}')); return JSON.parse(t.slice(a, b + 1)); };
  window.OI = { get role() { return role; }, iam: t => { me = t; tx({ t: 'iam', team: me }); } };
  window.claude = { use: async n => (n === 'db' ? (await ready, db) : n === 'sample' ? (role === 'host' ? sample : null) : null) };

  function startMusic() {
    const go = () => { try { if (typeof mOn !== 'undefined' && !mOn && typeof mu === 'function') mu(); } catch (e) {} };
    go(); // works right after the Create/Join click; otherwise start on the next tap
    document.addEventListener('pointerdown', function f() { go(); document.removeEventListener('pointerdown', f); }, { once: true });
  }
  function join(r, rm, k, c) { try { if (typeof A === 'function') A(); } catch (e) {} role = r; room = rm; key = k; create = c; $('#ge').textContent = ''; if (!ws || ws.readyState > 1) connect(); else if (open) tx({ t: 'hello', role, room, key, create }); }
  function showBadge() {
    let b = $('#rb'); if (!b) { b = document.createElement('div'); b.id = 'rb'; document.body.appendChild(b); }
    const link = location.origin + '/?room=' + room;
    b.innerHTML = 'Room <b>' + room + '</b> \u00b7 ' + (role === 'host' ? 'tap to copy join link' : 'connected');
    b.onclick = () => { if (role === 'host') { (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(() => say('Join link copied'), () => prompt('Join link', link)); } };
  }
  function build() {
    const css = document.createElement('style');
    css.textContent = '#gate{position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;background:rgba(3,26,31,.96);padding:16px;overflow:auto}#gate .gc{max-width:460px;width:100%;text-align:center;background:rgba(5,50,57,.95);border:1px solid #f0b84a;border-radius:22px;padding:22px;color:#fbf1d6;font:19px Amiri,Georgia,serif}#gate h2,#gate h3{font-family:"Cinzel Decorative",Georgia,serif;color:#f0b84a;margin:.3em 0}#gate input{font:inherit;margin:6px;padding:10px;width:80%;text-transform:uppercase;background:#0a1f26;color:#fbf1d6;border:1px solid #f0b84a;border-radius:10px;text-align:center}#gate input[type=password]{text-transform:none}#gate button{font:700 18px Amiri,serif;color:#241600;background:linear-gradient(#ffd98a,#d99a2b);border:0;border-radius:12px;padding:10px 18px;margin:6px;cursor:pointer}#gate hr{border:0;border-top:1px dashed rgba(240,184,74,.4);margin:16px 0}#ge{color:#ff8f80;min-height:1.4em}#rb{position:fixed;left:10px;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:5;background:rgba(4,37,43,.88);border:1px solid #f0b84a;border-radius:20px;padding:6px 12px;color:#ffe6a6;font:15px Amiri,serif;cursor:pointer}';
    document.head.appendChild(css);
    const g = document.createElement('div'); g.id = 'gate';
    g.innerHTML = '<div class="gc"><h2>Oasis Imperium</h2><h3>Join a game</h3><input id="gr" maxlength="4" placeholder="ROOM CODE" autocomplete="off"><br><button id="gj">Join</button><hr><h3>Host a game</h3><input id="gk" type="password" placeholder="Host key"><input id="gh" maxlength="4" placeholder="Room code (blank = new room)" autocomplete="off"><br><button id="gb">Create / resume room</button><p id="ge"></p></div>';
    document.body.appendChild(g);
    const q = new URLSearchParams(location.search).get('room');
    if (q) $('#gr').value = q.toUpperCase();
    $('#gj').onclick = () => { const c = $('#gr').value.trim(); if (c.length !== 4) return ($('#ge').textContent = 'Enter the 4-letter room code'); join('team', c, '', false); };
    $('#gb').onclick = () => { const k = $('#gk').value, c = $('#gh').value.trim(); if (!k) return ($('#ge').textContent = 'Enter the host key'); join('host', c, k, !c); };
    let saved = null; try { saved = JSON.parse(SS.getItem('oi') || 'null'); } catch (e) {}
    if (saved && saved.role) join(saved.role, saved.room, saved.key, false);
  }
  document.addEventListener('DOMContentLoaded', build);
})();
