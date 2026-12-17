import {icon} from './icons.js';

const $ = selector => document.querySelector(selector);

function action(label, handler, symbol) {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-label', label);
  if (symbol) button.append(icon(symbol));
  else button.textContent = label;
  button.onclick = handler;
  return button;
}

export function installMobile({go, clearQuery}) {
  const panel = $('.task-panel');
  const header = $('.task-header');
  const tools = $('.header-actions');
  const search = $('.search-box');
  const input = $('#search');
  const sidebar = $('#sidebar');
  const drawer = $('#menu');
  const close = action('关闭导航', () => {
    sidebar.classList.remove('open');
    drawer.focus();
  }, 'close');
  $('#search-toggle').replaceWith(close);
  close.className = 'icon-button';
  drawer.replaceChildren(icon('menu'));
  drawer.setAttribute('aria-label', '导航与账户');
  const sync = action('立即同步', () => $('#sync-now').click());
  sync.replaceChildren($('#sync-status'));
  $('.eyebrow').append(sync);
  const add = $('#add');
  add.setAttribute('aria-label','新建事项');
  add.replaceChildren(icon('plus'));
  panel.after(add);
  search.hidden = true;
  input.placeholder = '搜索当前清单';
  header.after(search);
  function endSearch() {
    search.hidden = true;
    input.value = '';
    clearQuery();
  }
  function toggleSearch() {
    if (search.hidden) {
      search.hidden = false;
      input.focus();
    } else {
      endSearch();
      input.dispatchEvent(new Event('input'));
    }
  }
  search.append(action('取消',toggleSearch));
  const options = action('清单选项', () => {
    const expanded = panel.classList.toggle('show-options');
    options.setAttribute('aria-expanded', String(expanded));
  }, 'more');
  options.setAttribute('aria-expanded','false');
  tools.append(action('搜索当前清单',toggleSearch,'search'),options);
  header.prepend(drawer);
  const bar = document.createElement('nav');
  bar.id = 'phone-tabs';
  bar.setAttribute('aria-label','切换清单');
  const tabs = [
    ['today','今日','sun'], ['inbox','收件箱','inbox'], ['forecast','预测','calendar'],
    ['projects','项目','folder'], ['perspective','透视','grid']
  ];
  const sheet = document.createElement('dialog');
  sheet.id = 'phone-perspectives';
  sheet.setAttribute('aria-label','透视');
  $('#workspace').append(sheet);
  function openPerspectives() {
    const heading = document.createElement('h2');
    heading.textContent = '透视';
    heading.append(action('关闭透视',()=>sheet.close(),'close'));
    sheet.replaceChildren(heading);
    for (const source of document.querySelectorAll('#perspective-nav button, #nav button')) {
      const link = source.cloneNode(true);
      link.draggable = false;
      link.onclick = () => { sheet.close(); source.click(); };
      sheet.append(link);
    }
    sheet.append(action('＋ 新建透视', () => {sheet.close(); $('#new-perspective').click();}));
    sheet.showModal();
  }
  for (const [key,label,symbol] of tabs) {
    const tab = action(label, key === 'perspective' ? openPerspectives : () => go(key),symbol);
    tab.append(label);
    tab.dataset.view = key;
    bar.append(tab);
  }
  panel.after(bar);
  return {
    reset() {
      endSearch();
      panel.classList.remove('show-options');
      options.setAttribute('aria-expanded','false');
      panel.scrollTop = 0;
    },
    update(view, query, batch) {
      panel.dataset.view = view;
      panel.classList.toggle('selecting',batch);
      const active = view === 'folder' ? 'projects' :
        tabs.some(([key])=>key===view) ? view : 'perspective';
      for (const tab of bar.children) {
        if (tab.dataset.view === active) tab.setAttribute('aria-current','page');
        else tab.removeAttribute('aria-current');
      }
      if (query) search.hidden = false;
    }
  };
}
