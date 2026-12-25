// v52: every BBR page's live link to the app. Same use as EventSource, but over a WebSocket, because OBS allows only 6 normal
// connections to one address across ALL browser sources. Falls back to the old kind if a WebSocket can't be opened.
(function () {
  const Old = window.EventSource;
  if (!window.WebSocket || window.BBRLive) return; window.BBRLive = true;
  function Live(url) {
    const me = this; me.onmessage = null; me.onerror = null; me.onopen = null; me.readyState = 0; me.url = url;
    let ws = null, timer = null, fails = 0, ever = false, old = null, shut = false, L = [];
    const say = (k, e) => { try { if (me['on' + k]) me['on' + k](e); } finally { for (const x of L) if (x[0] === k) x[1](e); } };
    const useOld = () => { old = new Old(url); old.onmessage = (e) => say('message', e); old.onerror = (e) => { me.readyState = old.readyState; say('error', e); }; old.onopen = (e) => { me.readyState = 1; say('open', e); }; };
    const go = () => {
      if (shut) return; me.readyState = 0;
      const u = new URL(url, location.href); u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
      let was = false;
      try { ws = new WebSocket(u.href); } catch (e) { return useOld(); }
      ws.onopen = (e) => { was = ever = true; fails = 0; me.readyState = 1; say('open', e); };
      ws.onmessage = (e) => say('message', e);
      ws.onclose = (e) => {
        if (shut) return; me.readyState = 0; say('error', e); if (!was) fails++;
        if (!ever && fails === 3 && Old) return fetch('/api/theme', { cache: 'no-store' }).then((r) => { if (r.ok) useOld(); else again(); }).catch(again);   // the app answers but WebSockets don't
        again();
      };
    };
    const again = () => { clearTimeout(timer); timer = setTimeout(go, 2000); };
    me.close = () => { shut = true; clearTimeout(timer); me.readyState = 2; if (ws) ws.close(); if (old) old.close(); };
    me.addEventListener = (k, f) => L.push([k, f]); me.removeEventListener = (k, f) => { L = L.filter((x) => x[0] !== k || x[1] !== f); };
    go();
  }
  window.BBREvents = Live;
})();
if (!window.BBREvents) window.BBREvents = window.EventSource;
