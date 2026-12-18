import {icon} from './icons.js';

const $ = selector => document.querySelector(selector);

// The editor stays mounted during rotation, Split View and Stage Manager resizing.
export function installTablet({closeEditor}) {
  const shell = $('.app-shell');
  const panel = $('.task-panel');
  const sidebar = $('#sidebar');
  const editor = $('#editor');
  const menu = $('#menu');
  const wide = matchMedia('(min-width: 960px)');
  const split = matchMedia('(min-width: 700px)');
  let hideNav = false;
  let hideDetails = false;

  function control(symbol, label, handler) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tablet-control';
    button.append(icon(symbol));
    button.title = label;
    button.setAttribute('aria-label',label);
    button.onclick = handler;
    return button;
  }

  // Put the non-modal task editor in the grid. Other editors remain modal.
  shell.append(editor);
  $('#edit-heading').tabIndex = -1;
  $('#entry').placeholder = '快速添加事项';
  $('#editor').setAttribute('aria-labelledby','edit-heading');
  menu.replaceChildren(icon('panelLeft'));
  menu.setAttribute('aria-controls','sidebar');
  menu.className = 'tablet-control';
  const details = control('panelRight','切换详情栏',()=>{
    if (editingTask()) {
      closeEditor();
      if (editingTask()) return;
      hideDetails = true;
    } else hideDetails = !hideDetails;
    layout();
  });
  details.id = 'tablet-details';
  details.setAttribute('aria-controls','inspector-empty editor');
  $('.header-actions').append(details);

  const options = control('more','清单选项',()=>{
    const expanded = panel.classList.toggle('show-options');
    options.setAttribute('aria-expanded',String(expanded));
  });
  options.setAttribute('aria-expanded','false');
  options.setAttribute('aria-controls','tools tablet-list-actions');
  $('.list-toolbar>div:last-child').id = 'tablet-list-actions';
  $('.list-toolbar>div:first-child').append(options);

  const editingTask = () => editor.open && editor.classList.contains('inspector-editor');
  function layout() {
    const editing = editingTask();
    const drawer = !split.matches || (!wide.matches && editing);
    const navVisible = drawer ? sidebar.classList.contains('open') : !hideNav;
    const showDetails = editing || (wide.matches && !hideDetails);
    shell.dataset.nav = drawer ? 'drawer' : navVisible ? 'docked' : 'hidden';
    shell.dataset.details = editing ? 'editor' : showDetails ? 'empty' : 'hidden';
    details.hidden = !wide.matches;
    details.setAttribute('aria-expanded',String(showDetails));
    menu.setAttribute('aria-expanded',String(navVisible));
    menu.setAttribute('aria-label',navVisible?'收起导航':'显示导航');
    if (!drawer) sidebar.classList.remove('open');
  }
  menu.onclick = () => {
    if (shell.dataset.nav === 'drawer') sidebar.classList.toggle('open');
    else hideNav = !hideNav;
    layout();
  };
  function dismissDrawer() {
    sidebar.classList.remove('open');
    layout();
  }
  $('#nav-scrim').onclick = dismissDrawer;
  document.addEventListener('keydown', event=>{
    if (event.key==='Escape' && sidebar.classList.contains('open') && !document.querySelector('dialog:modal')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      dismissDrawer();
      menu.focus();
    }
  },true);
  for (const breakpoint of [wide,split]) breakpoint.addEventListener('change', dismissDrawer);
  new MutationObserver(layout).observe(editor,{attributes:true,attributeFilter:['open']});
  layout();

  return {
    reset() {
      panel.classList.remove('show-options');
      options.setAttribute('aria-expanded','false');
      panel.scrollTop = 0;
      dismissDrawer();
    },
    update(batch) {
      panel.classList.toggle('selecting',batch);
    },
    openTask() {
      hideDetails = false;
      dismissDrawer();
      $('#fields').scrollTop = 0;
      $('#edit-heading').focus({preventScroll:true});
    }
  };
}
