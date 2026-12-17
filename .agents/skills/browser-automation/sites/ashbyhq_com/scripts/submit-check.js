(async () => {
  const btn = Array.from(document.querySelectorAll('button')).find(b=>/submit application/i.test(b.innerText||''));
  if (!btn) return 'no-btn';
  btn.click(); await new Promise(r=>setTimeout(r,5000));
  const errs = Array.from(document.querySelectorAll('[role=alert], [class*="error"]')).map(e=>e.innerText.trim()).filter(t=>t&&t.length<200&&/missing|required|error/i.test(t));
  return JSON.stringify({errs: errs.slice(0,6), done: !document.querySelector('#_systemfield_email')});
})()
