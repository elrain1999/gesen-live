(() => {
  const form = document.querySelector('form');
  const rows = [...document.querySelectorAll('[data-day]')];
  const filters = {day:'曜日',area:'地域',venue:'店舗',game:'ゲーム'};
  for (const [key,label] of Object.entries(filters)) {
    const select = document.createElement('select');
    select.name = key;
    select.setAttribute('aria-label',label);
    select.add(new Option(label+'すべて',''));
    const values = [...new Set(rows.map(row=>row.dataset[key]))];
    if (key!=='day') values.sort(new Intl.Collator('ja').compare);
    for (const value of values) select.add(new Option(value,value));
    form.insertBefore(select,form.lastElementChild);
  }
  function filter() {
    const conditions = [...new FormData(form)];
    for (const row of rows) row.hidden = conditions.some(([key,v])=>v && row.dataset[key]!==v);
    for (const section of document.querySelectorAll('section')) section.hidden = !section.querySelector('li:not([hidden])');
    document.querySelector('output').textContent = rows.filter(row=>!row.hidden).length+'件';
  }
  form.hidden = false;
  form.onchange = filter;
  form.onreset = event => {
    event.preventDefault();
    for (const select of form.querySelectorAll("select")) select.selectedIndex = 0;
    filter();
  };
  filter();
})();
