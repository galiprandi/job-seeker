(() => {
  const slug = location.pathname.split('/')[1];
  const re = new RegExp('/' + slug + '/[0-9a-f-]{30,}');
  const jobs = Array.from(document.querySelectorAll('a[href]'))
    .map(a => ({href: a.href.split('?')[0], text: (a.innerText||'').trim().replace(/\n+/g,' | ')}))
    .filter(j => re.test(j.href) && j.text.length > 10);
  const uniq = [...new Map(jobs.map(j=>[j.href,j])).values()];
  return JSON.stringify(uniq.map(j => j.href + ' || ' + j.text.slice(0,110)));
})()
