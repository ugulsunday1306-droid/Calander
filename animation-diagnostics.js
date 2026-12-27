/* Bounded first-use measurements. Never record event/memo contents. */
document.addEventListener('DOMContentLoaded', () => {
  const counts = new Map();
  const selectors = '#btn-goto-calendar, #btn-goto-memo, #calendar-week-btn, #calendar-month-btn';
  let sample = null, raf = 0, timer = 0;
  const observers = [];
  const round = number => Math.round(number * 100) / 100;
  const output = value => {
    const line = `[ANIMATION_DIAG] ${JSON.stringify(value)}\n`;
    if (window.electronAPI?.perfLogAppend) window.electronAPI.perfLogAppend(line);
    else console.info(line);
  };
  const collect = entries => {
    if (!sample) return;
    for (const entry of entries) {
      if (entry.startTime + entry.duration < sample.start) continue;
      sample.longFrames.push({type:entry.entryType, start:round(entry.startTime - sample.start), duration:round(entry.duration),
        renderStart:entry.renderStart ? round(entry.renderStart - sample.start) : null,
        styleAndLayoutStart:entry.styleAndLayoutStart ? round(entry.styleAndLayoutStart - sample.start) : null,
        scripts:(entry.scripts || []).map(script => ({name:script.sourceFunctionName || script.invoker,
          duration:round(script.duration), forcedLayout:round(script.forcedStyleAndLayoutDuration || 0)}))});
    }
  };
  const finish = reason => {
    if (!sample) return;
    for (const observer of observers) { collect(observer.takeRecords()); observer.disconnect(); }
    observers.length = 0;
    cancelAnimationFrame(raf); clearTimeout(timer);
    const result = sample; sample = null;
    const gaps = result.gaps.slice().sort((a,b) => a-b);
    result.reason = reason;
    result.elapsed = round(performance.now() - result.start);
    result.maxFrameGap = gaps.length ? round(gaps[gaps.length - 1]) : null;
    result.medianFrameGap = gaps.length ? round(gaps[Math.floor(gaps.length / 2)]) : null;
    result.framesOver33ms = gaps.filter(gap => gap > 33.4).length;
    delete result.gaps;
    output(result);
  };
  // Measure existing functions without replacing their behavior or triggering work.
  const wrap = (owner, key, label) => {
    const original = owner[key];
    if (typeof original !== 'function') return;
    owner[key] = function(...args) {
      if (!sample) return original.apply(this, args);
      const start = performance.now(), current = sample;
      try { return original.apply(this, args); }
      finally {
        const item = current.work[label] || {calls:0, total:0, max:0};
        const duration = performance.now() - start;
        item.calls++; item.total = round(item.total + duration); item.max = round(Math.max(item.max, duration));
        current.work[label] = item;
      }
    };
  };
  ['renderEvents','renderCurrentWeek','renderMemoCanvas','updateCanvasBoardBounds'].forEach(key => wrap(window,key,key));
  if (window.lucide) wrap(window.lucide,'createIcons','lucide.createIcons');
  if (window.monthCalendar) wrap(window.monthCalendar,'refresh','monthCalendar.refresh');
  window.electronAPI?.getPerfEnv?.().then(env => output({type:'environment', electron:env.electron, chrome:env.chrome, gpu:env.gpu})).catch(() => {});
  window.electronAPI?.startAnimationTrace?.().then(result => output({type:'render-trace', status:result.status})).catch(() => {});
  document.addEventListener('click', event => {
    const control = event.target.closest(selectors);
    if (!control || document.hidden) return;
    finish('interrupted-by-next-click');
    const run = (counts.get(control.id) || 0) + 1;
    counts.set(control.id, run);
    if (run > 3) return;
    performance.mark(`transition:${control.id}:${run}`);
    sample = {type:'transition', control:control.id, run, start:performance.now(),
      warmups:performance.getEntriesByName('liquid-warmup-complete').length,
      workspaceWarmups:performance.getEntriesByName('workspace-warmup-complete').length,
      viewport:[innerWidth,innerHeight,devicePixelRatio],
      cards:document.querySelectorAll('.memo-item').length,
      images:document.querySelectorAll('.memo-item img').length,
      gaps:[], longFrames:[], work:{}};
    for (const type of ['long-animation-frame','longtask']) {
      if (!PerformanceObserver.supportedEntryTypes.includes(type)) continue;
      const observer = new PerformanceObserver(list => collect(list.getEntries()));
      observer.observe({type, buffered:false}); observers.push(observer);
    }
    let last = sample.start;
    const tick = timestamp => {
      if (!sample) return;
      if (timestamp >= last) sample.gaps.push(timestamp - last);
      last = timestamp; raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    timer = setTimeout(() => finish('complete'), 1200);
  }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) finish('hidden'); });
  window.addEventListener('pagehide', () => finish('pagehide'));
});
