(() => {
  if (window.GM_getValue) return;
  const P = 'gm_shim:';
  const get = (k, d) => { try { const r = localStorage.getItem(P + k); return r === null ? d : JSON.parse(r); } catch { return d; } };
  const set = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)); } catch {} };
  window.GM_getValue = get;
  window.GM_setValue = set;
  window.GM_deleteValue = (k) => { try { localStorage.removeItem(P + k); } catch {} };
  window.GM_listValues = () => Object.keys(localStorage).filter(k => k.startsWith(P)).map(k => k.slice(P.length));
  window.GM_addStyle = (css) => {
    const s = document.createElement('style');
    s.textContent = css;
    const host = () => document.head || document.documentElement;
    if (host()) host().appendChild(s);
    else {
      const mo = new MutationObserver(() => { if (host()) { host().appendChild(s); mo.disconnect(); } });
      mo.observe(document, { childList: true, subtree: true });
    }
    return s;
  };
  window.GM_registerMenuCommand = (l, f) => { (window.__NS_MENU ||= []).push({ l, f }); return l; };
  window.GM_unregisterMenuCommand = () => {};
  window.GM_notification = (o) => console.log('[ns-notify]', o?.text || o);
  window.GM_openInTab = (u) => window.open(u, '_blank', 'noopener');
  window.GM_xmlhttpRequest = (o) => {
    const x = new XMLHttpRequest();
    try {
      x.open(o.method || 'GET', o.url, true);
      if (o.responseType) x.responseType = o.responseType;
      if (o.timeout) x.timeout = o.timeout;
      if (o.headers) Object.entries(o.headers).forEach(([k, v]) => x.setRequestHeader(k, v));
      x.onload = () => o.onload?.({ status: x.status, statusText: x.statusText, response: x.response, responseText: x.responseText, responseHeaders: x.getAllResponseHeaders(), finalUrl: x.responseURL });
      x.onerror = () => o.onerror?.(x);
      x.ontimeout = () => o.ontimeout?.(x);
      x.onabort = () => o.onabort?.(x);
      x.send(o.data ?? null);
    } catch (e) { o.onerror?.(e); }
    return { abort: () => x.abort() };
  };
  window.unsafeWindow = window;
})();
