'use strict';
(() => {
  const message = document.getElementById('message');
  const state = document.getElementById('state');
  const enter = document.getElementById('enter');
  const retry = document.getElementById('retry');
  const target = /^https:\/\/(?:[a-z0-9]+(?:-[a-z0-9]+){1,10}\.trycloudflare\.com|[a-z0-9-]{8,56}\.(?:app\.)?lhr\.life)\/$/;
  function show(kind, text, destination) {
    state.dataset.state = kind;
    message.textContent = text;
    enter.hidden = !destination;
    if (destination) enter.href = destination;
    else enter.removeAttribute('href');
    retry.disabled = kind === 'pending';
    retry.className = destination || retry.disabled ? 'retry' : 'go';
  }
  async function read(url, signal) {
    const response = await fetch(url, {cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer', redirect:'error', signal});
    if (!response.ok || !/^application\/json\b/i.test(response.headers.get('content-type') || '')) throw Error('unavailable');
    return response.json();
  }
  async function check() {
    show('pending', '正在检查主机连接…');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    let route;
    try {
      const config = await read('./route.json?t=' + Date.now(), controller.signal);
      if (config.version !== 1) throw Error('version');
      if (config.target === null) return show('error','邀请人尚未开启分享，请稍后重试。');
      if (typeof config.target !== 'string' || !target.test(config.target) || config.target.length > 92 || /\s/.test(config.target)) throw Error('target');
      route = config.target;
      const health = await read(route + 'ready', controller.signal);
      if (health.service !== 'Ghichep' || health.version !== 1 || health.origin !== route) return show('error','主机验证失败，请联系邀请人更新入口。');
      const provider = route.endsWith('.lhr.life/') ? 'localhost.run' : 'Cloudflare';
      show('on','主机已连接 · 经 ' + provider + ' 转发', route);
    } catch (_) {
      show('error',route ? '当前网络未能连到主机，请重试或联系邀请人。' : '暂时无法读取邀请入口，请重试。');
    } finally {
      clearTimeout(timer);
    }
  }
  retry.addEventListener('click', check);
  window.addEventListener('pageshow', e => {if(e.persisted) check();});
  check();
})();
