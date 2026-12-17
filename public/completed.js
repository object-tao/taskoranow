// Completed tasks are paged as individual records, independent of outline folding.
const PAGE_SIZE = 20;

export function completionDate(task) {
  return typeof task.completed === 'string' && /^\d{4}-\d{2}-\d{2}/.test(task.completed)
    ? task.completed.slice(0, 10) : '';
}

export function completedPage(tasks, requested = 1) {
  const sorted = tasks.slice().sort((a, b) => completionDate(b).localeCompare(completionDate(a)));
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, requested));
  const start = (page - 1) * PAGE_SIZE;
  return {page, pages, total: sorted.length, items: sorted.slice(start, start + PAGE_SIZE)};
}

export function pageControls({page, pages}, changePage) {
  const nav = document.createElement('nav');
  nav.className = 'completed-pages';
  nav.setAttribute('aria-label', '已完成事项分页');
  function step(text, target) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.disabled = target < 1 || target > pages;
    button.onclick = () => changePage(target);
    return button;
  }
  const jump = document.createElement('select');
  jump.setAttribute('aria-label', '跳转至已完成事项页');
  for (let i = 1; i <= pages; i++) {
    jump.add(new Option('第 ' + i + ' / ' + pages + ' 页', String(i), false, i === page));
  }
  jump.onchange = () => changePage(Number(jump.value));
  nav.append(step('上一页', page - 1), jump, step('下一页', page + 1));
  return nav;
}
