(async () => {
  const btn = Array.from(document.querySelectorAll('a, button'))
    .find(b => /^apply/i.test((b.innerText||'').trim()) && (b.innerText||'').trim().length < 30);
  if (!btn) return 'no-btn';
  const href = btn.href || null;
  if (href && href.includes('/application')) { location.href = href; return 'nav:'+href; }
  btn.click(); await new Promise(r=>setTimeout(r,2500));
  return 'clicked:' + location.href;
})()
