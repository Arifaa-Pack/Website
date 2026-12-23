/*
  Phones: the lists on the label form (LabelForm.tsx) in the site's own look, not the browser's grey
  menu. The <select> stays as the record (hidden); a button shows the choice, and a tap opens the
  options right under it, inside the label (so nothing is cut off at its edge). A pick closes it.
*/
export function themedSelect(select: HTMLSelectElement) {
  const box = document.createElement('div');
  box.className = 'lsel';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'lsel__btn';
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-label', select.getAttribute('aria-label') || '');
  const list = document.createElement('ul');
  list.className = 'lsel__list';
  list.setAttribute('role', 'listbox');
  list.hidden = true;
  const opts = [...select.options].filter((o) => !o.disabled);
  opts.forEach((o) => {
    const li = document.createElement('li');
    li.setAttribute('role', 'option');
    li.dataset.value = o.value;
    li.textContent = o.textContent;
    li.tabIndex = -1;
    li.addEventListener('click', () => { choose(o.value); close(true); });
    li.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); li.click(); }
      if (e.key === 'ArrowDown') { e.preventDefault(); (li.nextElementSibling as HTMLElement)?.focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); (li.previousElementSibling as HTMLElement)?.focus(); }
    });
    list.append(li);
  });
  const sync = () => {
    const cur = select.selectedOptions[0];
    btn.textContent = cur?.textContent || '';
    btn.classList.toggle('is-empty', !select.value);
    list.querySelectorAll<HTMLElement>('[role="option"]').forEach((li) => li.setAttribute('aria-selected', String(li.dataset.value === select.value)));
  };
  function choose(v: string) {
    if (select.value === v) return;
    select.value = v;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function open() {
    document.dispatchEvent(new CustomEvent('lsel:open', { detail: box })); // (one list open at a time)
    list.hidden = false;
    box.classList.add('is-open');
    btn.setAttribute('aria-expanded', 'true');
    (list.querySelector<HTMLElement>('[aria-selected="true"]') || list.firstElementChild as HTMLElement)?.focus({ preventScroll: true });
  }
  function close(focusBtn = false) {
    if (list.hidden) return;
    list.hidden = true;
    box.classList.remove('is-open');
    btn.setAttribute('aria-expanded', 'false');
    if (focusBtn) btn.focus({ preventScroll: true });
  }
  btn.addEventListener('click', () => (list.hidden ? open() : close()));
  list.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(true); });
  document.addEventListener('lsel:open', (e) => { if ((e as CustomEvent).detail !== box) close(); });
  document.addEventListener('click', (e) => { if (!box.contains(e.target as Node)) close(); });
  select.addEventListener('change', sync);
  select.addEventListener('lsel:sync', sync);
  select.hidden = true;
  select.tabIndex = -1;
  select.after(box);
  box.append(btn, list);
  sync();
}
