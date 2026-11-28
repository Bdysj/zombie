import { PeashooterView } from './plant-view.js';

'use strict';
(() => {
  const root = document.getElementById('pea-demo');
  const el = id => root.querySelector('#pea-' + id);
  const config = JSON.parse(document.getElementById('plant-config').textContent);
  let view;
  try {
    view = new PeashooterView(el('scene'), config);
  } catch (error) {
    el('scene').textContent = 'Three.js场景无法初始化。请使用支持WebGL2的浏览器，并通过本地预览服务打开。';
    el('status').textContent = error.message;
    root.querySelectorAll('button, input').forEach(control => { control.disabled = true; });
    console.error(error);
    return;
  }
  const levels = config.stars;
  const timeline = config.fiveStarTrait.timelineSeconds;
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const state = {
    star: config.preview.initialStar, t: 0, hit: false,
    playing: false, paused: false, done: false,
    systemReduced: media.matches, userReduced: false, visible: true
  };
  let frame = null;
  let last = 0;
  const reduced = () => state.systemReduced || state.userReduced;
  const impactTime = () => state.star === 5
    ? timeline.biteAndDealDamage : config.preview.normalDemoImpactSeconds;
  function stop() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  }
  function render() {
    const v = levels[state.star - 1];
    const five = state.star === 5;
    const remainingHp = config.preview.targetHp - (state.hit ? v.damage : 0);
    root.querySelectorAll('[data-star]').forEach(button => {
      button.setAttribute('aria-pressed', String(+button.dataset.star === state.star));
    });
    el('reduce').checked = reduced();
    el('reduce').disabled = state.systemReduced;
    el('reduce-label').textContent = state.systemReduced
      ? '跟随系统减少动态 · 静态结果' : '减少动态，直接查看结果';
    el('damage').textContent = v.damage;
    el('cd').textContent = v.intervalSeconds.toFixed(2) + 's';
    el('life').textContent = v.hp;
    el('dps').textContent = (v.damage / v.intervalSeconds).toFixed(2);
    el('hp').textContent = '目标生命 ' + remainingHp + ' / ' + config.preview.targetHp;
    el('float').textContent = state.hit ? '−' + v.damage : '';
    view.update(state);
    el('play').textContent = state.done ? '再播放一次' : '播放一次攻击';
    el('play').disabled = state.playing || state.paused;
    el('pause').disabled = !state.playing && !state.paused;
    el('pause').textContent = state.paused ? '继续' : '暂停';
    let label = five
      ? '5星已就绪：种子下潜，巨荚从目标脚下破土。'
      : state.star + '星已就绪：单颗豌豆直线命中。';
    if (state.t > 0) {
      if (five) {
        label = state.t < timeline.undergroundTrace ? '注能下潜 · 尚未造成伤害'
          : state.t < timeline.emerge ? '地下追踪 · 尚未造成伤害'
          : state.t < timeline.biteAndDealDamage ? '巨荚破土张口 · 尚未造成伤害'
          : state.t < timeline.retract ? '巨荚咬合 · 已结算' + v.damage + '伤害一次'
          : '荚壳收回 · 无额外伤害';
      } else {
        label = state.hit ? '豌豆命中 · 已结算' + v.damage + '伤害一次'
          : '豌豆飞行中 · 尚未造成伤害';
      }
    }
    if (state.done) {
      label = (reduced() ? '静态结果：' : '本次攻击完成：') + v.damage
        + '伤害，目标剩余' + remainingHp + '生命。';
    }
    if (state.paused) label = '已暂停 · ' + label;
    if (el('status').textContent !== label) el('status').textContent = label;
  }
  function reset() {
    stop();
    Object.assign(state, { t: 0, hit: false, playing: false, paused: false, done: false });
    render();
  }
  function settle() {
    if (!state.hit && state.t >= impactTime()) state.hit = true;
  }
  function completeStatic() {
    stop();
    state.t = levels[state.star - 1].intervalSeconds;
    settle();
    state.playing = false;
    state.paused = false;
    state.done = true;
    render();
  }
  function pause() {
    if (!state.playing) return;
    stop();
    state.playing = false;
    state.paused = true;
    render();
  }
  function tick(now) {
    frame = null;
    if (!state.playing) return;
    if (document.hidden || !state.visible) { pause(); return; }
    const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000));
    last = now;
    state.t = Math.min(levels[state.star - 1].intervalSeconds, state.t + dt);
    settle();
    if (state.t >= levels[state.star - 1].intervalSeconds) {
      state.playing = false;
      state.done = true;
    }
    render();
    if (state.playing) frame = requestAnimationFrame(tick);
  }
  function start() {
    if (!state.visible || document.hidden) return;
    if (reduced()) { completeStatic(); return; }
    last = performance.now();
    state.playing = true;
    state.paused = false;
    render();
    frame = requestAnimationFrame(tick);
  }
  el('play').addEventListener('click', () => { reset(); start(); });
  el('pause').addEventListener('click', () => state.paused ? start() : pause());
  root.querySelectorAll('[data-star]').forEach(button => {
    button.addEventListener('click', () => { state.star = +button.dataset.star; reset(); });
  });
  el('reduce').addEventListener('change', () => {
    state.userReduced = el('reduce').checked;
    if (reduced() && (state.playing || state.paused)) { completeStatic(); return; }
    render();
  });
  function systemChange(event) {
    state.systemReduced = event.matches;
    if (reduced() && (state.playing || state.paused)) { completeStatic(); return; }
    render();
  }
  if (media.addEventListener) media.addEventListener('change', systemChange);
  else media.addListener(systemChange);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      const latest = entries[entries.length - 1];
      state.visible = latest.isIntersecting && latest.intersectionRatio >= .1;
      if (!state.visible) pause();
    }, { threshold: [0, .1] }).observe(root);
  }
  window.addEventListener('pagehide', event => {
    if (!event.persisted) { stop(); view.dispose(); }
  });
  render();
})();
