const $ = selector => document.querySelector(selector);
const mobile = location.hostname === 'app.taskoranow.com' ||
  (['127.0.0.1', 'localhost'].includes(location.hostname) && new URLSearchParams(location.search).has('mobile'));
// iPadOS can request the desktop site. Use the device screen for the input
// layout and the available window width for the number of visible panes.
const tablet = /iPad/.test(navigator.userAgent) || ((navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches) &&
  (navigator.platform === 'MacIntel' || Math.min(screen.width, screen.height) >= 600));
if (tablet || mobile) {
  document.documentElement.classList.add(tablet ? 'tablet' : 'mobile');
  document.querySelector('meta[name="viewport"]').content += ',viewport-fit=cover';
}
const form = $('#auth-form');
const error = $('#auth-error');
const retry = $('#auth-retry');
const busy = $('#auth-progress');
let registering = false;
let checking = false;
let started = false;

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

function setMode(register) {
  registering = register;
  $('#auth-heading').textContent = register ? '建立你的序事空间' : '欢迎回来';
  $('#auth-kicker').textContent = register ? 'START YOUR SYSTEM' : 'WELCOME BACK';
  $('#auth-description').textContent = register ? '账户用于安全同步你的任务与项目。' : '登录后继续梳理今天真正重要的事情。';
  $('#auth-password').placeholder = register ? '至少 10 个字符' : '输入密码';
  $('#auth-name-wrap').hidden = !register;
  $('#auth-password').autocomplete = register ? 'new-password' : 'current-password';
  $('#auth-password').value = '';
  $('#auth-submit').textContent = register ? '创建并进入' : '进入工作台';
  $('#auth-login-tab').setAttribute('aria-pressed', String(!register));
  $('#auth-register-tab').setAttribute('aria-pressed', String(register));
  error.textContent = '';
}

async function auth(endpoint, body) {
  const res = await fetch('/api/auth/' + endpoint, {
    credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(20000),
    ...(body && {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)})
  });
  const data = await res.json();
  if (!res.ok) {
    const messages = {
      INVALID_EMAIL_OR_PASSWORD: '邮箱或密码不正确',
      INVALID_EMAIL: '请检查邮箱格式',
      USER_ALREADY_EXISTS: '此邮箱已经注册，请登录',
      USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: '此邮箱已经注册，请登录',
      PASSWORD_TOO_SHORT: '密码至少需要 10 个字符'
    };
    throw new Error(res.status === 429 ? '操作频繁，请稍后重试' :
      messages[data?.code] || '账户服务暂时不可用，请稍后再试');
  }
  return data;
}

async function enter(submission) {
  if (checking || started) return;
  checking = true;
  retry.hidden = true;
  error.textContent = '';
  $('#auth-fields').disabled = true;
  busy.hidden = !!submission;
  let warn = false;
  try {
    if (submission) {
      const {email, password} = submission;
      const result = await auth(registering ? 'sign-up/email' : 'sign-in/email', submission);
      warn = password === email;
      $('#auth-password').value = '';
      if (!result?.user?.id) throw new Error('登录未完成，请重试');
    }
    // Verify the cookie before loading any local account data or workspace handlers.
    const session = await auth('get-session');
    if (!session?.user?.id || !session.session?.expiresAt ||
        !(Date.parse(session.session.expiresAt) > Date.now())) {
      if (submission) throw new Error('未能建立会话，请允许浏览器保存本站 Cookie 后重试');
      return;
    }
    if (submission && session.user.email.toLowerCase() !== submission.email.toLowerCase())
      throw new Error('账户已切换，请重新登录');
    const {startWorkspace} = await import('./app.js');
    const root = $('#workspace');
    root.append($('#workspace-template').content);
    startWorkspace(session, warn);
    started = true;
    clearRegisterLink();
    form.reset();
    $('#auth-page').remove();
    root.hidden = false;
  } catch (e) {
    if ($('#workspace').childElementCount) {
      $('#workspace').replaceChildren();
      error.textContent = '工作台加载失败，请检查浏览器存储权限后刷新页面';
      retry.onclick = () => location.reload();
      retry.hidden = false;
    } else {
      error.textContent = !navigator.onLine ? '请联网后验证登录状态' :
        e.name === 'Error' ? e.message : '连接失败，请检查网络后重试';
      retry.hidden = !submission ? false : navigator.onLine;
    }
  } finally {
    if (!started) {
      busy.hidden = true;
      form.hidden = false;
      $('#auth-fields').disabled = false;
    }
    checking = false;
  }
}

function clearRegisterLink() {
  if (location.hash === '#register') history.replaceState(history.state, '', location.pathname + location.search);
}
$('#auth-login-tab').onclick = () => {
  clearRegisterLink();
  setMode(false);
};
$('#auth-register-tab').onclick = () => setMode(true);
retry.onclick = () => enter();
form.onsubmit = event => {
  event.preventDefault();
  const email = $('#auth-email').value.trim();
  enter({email, password: $('#auth-password').value, ...(registering ?
    {name: $('#auth-name').value.trim() || email.split('@')[0]} : {rememberMe: true})});
};
window.addEventListener('online', () => {
  if (!started && !retry.hidden) enter();
});
setMode(location.hash === '#register');
window.addEventListener('hashchange', () => {
  if (!started) setMode(location.hash === '#register');
});
enter();
