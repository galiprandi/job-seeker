// Ashby mega-fill eval snippet — fills name/email/phone/links, yes-no groups,
// checkboxes and generic textareas on an Ashby application form.
//
// Config contract: set window.__ASHBY_FILL__ before running, e.g.
//   eval "window.__ASHBY_FILL__={name:'Jane Doe',email:'jane@x.com',phone:'+1...',
//     linkedin:'https://linkedin.com/in/jane',github:'',website:'',location:'Argentina',
//     bio:'<short professional bio>',k8s:'<k8s answer>',cloud:'<cloud answer>',
//     links:'<urls answer>',why:'<motivation answer>'}"
// Missing keys fall back to __PLACEHOLDER__ tokens — replace them via sed or
// always provide the keys you need. Never commit real personal data here.
(async () => {
  const P = window.__ASHBY_FILL__ || {};
  const V = (k, fb) => P[k] || fb;
  const setVal = (el, v) => {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, v);
    el.dispatchEvent(new Event('input', {bubbles:true}));
    el.dispatchEvent(new Event('change', {bubbles:true}));
  };
  const filled = [], skipped = [];
  // system fields
  const sys = {
    '_systemfield_name': V('name', '__CANDIDATE_NAME__'),
    '_systemfield_email': V('email', '__CANDIDATE_EMAIL__'),
  };
  for (const [n,v] of Object.entries(sys)) {
    const el = document.querySelector(`[name="${n}"]`);
    if (el) { setVal(el,v); filled.push(n); } else skipped.push(n);
  }
  // phone (tel input)
  const tel = document.querySelector('input[type=tel]');
  if (tel) { setVal(tel, V('phone', '__CANDIDATE_PHONE__')); filled.push('phone'); }
  // linkedin-ish text input (UUID name, placeholder Type here)
  const uuidInputs = Array.from(document.querySelectorAll('input[type=text]')).filter(i => /^[0-9a-f-]{36}$/.test(i.name));
  for (const i of uuidInputs) {
    const label = (i.closest('[class*="fieldEntry"],div')?.innerText||'').slice(0,100);
    if (/linkedin/i.test(label)) { setVal(i,V('linkedin','__CANDIDATE_LINKEDIN__')); filled.push('linkedin'); }
    else if (/github/i.test(label)) { setVal(i,V('github','__CANDIDATE_GITHUB__')); filled.push('github'); }
    else if (/website|portfolio|blog/i.test(label)) { setVal(i,V('website','__CANDIDATE_WEBSITE__')); filled.push('web'); }
  }
  // location autocomplete
  const loc = document.querySelector('input[placeholder*="typing" i], input[placeholder*="location" i]');
  if (loc) { setVal(loc, V('location', '__CANDIDATE_LOCATION__')); filled.push('loc:typed'); }
  // yes/no button groups
  const entries = Array.from(document.querySelectorAll('[class*="fieldEntry"]'));
  for (const e of entries) {
    const q = (e.innerText||'').slice(0,300);
    const yesBtn = Array.from(e.querySelectorAll('button')).find(b=>/^yes$/i.test((b.innerText||'').trim()));
    const noBtn = Array.from(e.querySelectorAll('button')).find(b=>/^no$/i.test((b.innerText||'').trim()));
    if (!yesBtn && !noBtn) continue;
    let want = null;
    if (/authorized to work|legally authorized|eligible to work|right to work/i.test(q)) want='yes';
    else if (/sponsor/i.test(q)) want='no';
    else if (/relocat|willing to (move|relocate)|open to relocat/i.test(q)) want='yes';
    else if (/visa|work permit|authorized.*country/i.test(q)) want='yes';
    else if (/on-?call|24x7|rotation|weekend|night/i.test(q)) want='yes';
    else if (/gender|race|ethnic|veteran|disability|pronoun/i.test(q)) want='skip-demographic';
    else if (/ai|ml|machine learning|llm|generative|python|kubernetes|aws|cloud/i.test(q) && /experience|familiar|worked|proficien/i.test(q)) want='yes';
    else want='yes'; // default yes for yes/no required questions
    if (want==='skip-demographic') { skipped.push('demo:'+q.slice(0,50)); continue; }
    const btn = want==='yes'?yesBtn:noBtn;
    if (btn && btn.getAttribute('aria-checked')!=='true') { btn.click(); filled.push('yn:'+(want)+'::'+q.slice(0,40)); }
  }
  // checkboxes: check consent/agreement, skip sponsorship-style
  for (const cb of document.querySelectorAll('input[type=checkbox]')) {
    const lab = (cb.closest('label')?.innerText || cb.parentElement?.innerText || '').slice(0,120);
    if (/consent|agree|privacy|terms|certif|accurate|acknowledg/i.test(lab) && !cb.checked) { cb.click(); filled.push('cb:'+lab.slice(0,30)); }
  }
  // textareas: fill empty ones with tailored generic answer
  const taAnswer = V('bio', '__CANDIDATE_BIO__');
  for (const ta of document.querySelectorAll('textarea')) {
    if (ta.name==='g-recaptcha-response') continue;
    const q = ((ta.closest('[class*="fieldEntry"]')||ta.parentElement.parentElement)?.innerText||'').slice(0,200);
    const cur = ta.value || '';
    if (!cur.trim()) {
      let ans = taAnswer;
      if (/kubernetes|k8s/i.test(q)) ans = V('k8s', taAnswer);
      else if (/aws|cloud|gcp|azure/i.test(q)) ans = V('cloud', taAnswer);
      else if (/linkedin|url|link|portfolio|github/i.test(q)) ans = V('links', taAnswer);
      else if (/why|interest|motivat|tell us|cover|about you/i.test(q)) ans = V('why', taAnswer);
      setVal(ta, ans); filled.push('ta:'+q.slice(0,35));
    }
  }
  return JSON.stringify({filled: filled.slice(0,30), nFilled: filled.length, skipped});
})()
