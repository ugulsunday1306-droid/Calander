document.addEventListener('DOMContentLoaded', () => {
  const startupWarmups = [];
  window.prepareLiquidAnimations = () => Promise.all(startupWarmups.map(prepare => prepare()));
  document.querySelectorAll('.workspace-tabs').forEach(tabs => {
  const lens = tabs?.querySelector('.workspace-tab-indicator');
  if (!lens) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const slotWidth = () => tabs.querySelector('.workspace-tab').offsetWidth;
  let target = tabs.classList.contains('memo-active') ? slotWidth() : 0;
  let travel = null;
  let frame = 0;
  // Reuse a single effect; prepare it after first paint without moving the lens.
  const motion = new Animation(new KeyframeEffect(lens, [], {
    duration: 740, easing: 'linear'
  }), document.timeline);
  let warming = false;
  let warmed = false;
  let interacted = false;
  let idle = null;
  let paintFrame = 0;
  const cancelWarmup = () => {
    cancelAnimationFrame(paintFrame);
    if (idle !== null) {
      if ('cancelIdleCallback' in window) window.cancelIdleCallback(idle);
      else clearTimeout(idle);
      idle = null;
    }
    if (warming) {
      warming = false;
      motion.onfinish = null;
      motion.cancel();
    }
  };
  const warmup = (done = () => {}) => {
    idle = null;
    if (interacted || warmed || reduced.matches || document.hidden) { done(); return; }
    const style = getComputedStyle(lens);
    const still = { width: style.width, transform: style.transform, borderRadius: style.borderRadius };
    const w = slotWidth(), h = lens.offsetHeight;
    motion.effect.setKeyframes([
      still,
      { width: `${w * .86}px`, transform: `translateX(${w * 1.14}px) scaleY(.4)`, borderRadius: '75% 25% 25% 75% / 50% 50% 50% 50%' },
      { width: `${h * .58}px`, transform: `translateX(${2 * w - h * .58}px) scaleY(1.12)`, borderRadius: '999px' },
      { width: `${w}px`, transform: `translateX(${w}px)`, borderRadius: '999px' },
      still
    ]);
    motion.effect.updateTiming({ duration: 420 });
    warming = true;
    motion.onfinish = () => {
      warming = false;
      warmed = true;
      performance.mark('liquid-warmup-complete');
      motion.onfinish = null;
      motion.cancel();
      done();
    };
    motion.play();
  };
  const scheduleWarmup = () => {
    if (interacted || warmed || reduced.matches || document.hidden) return;
    cancelWarmup();
    // Small lens only: do not reserve GPU layers for the huge memo canvas.
    lens.style.willChange = 'transform, width';
    paintFrame = requestAnimationFrame(() => {
      paintFrame = requestAnimationFrame(() => {
        idle = 'requestIdleCallback' in window
          ? window.requestIdleCallback(() => warmup(), { timeout: 800 })
          : setTimeout(() => warmup(), 120);
      });
    });
  };
  startupWarmups.push(() => new Promise(resolve => { cancelWarmup(); warmup(resolve); }));
  if (!document.getElementById('startup-splash')) scheduleWarmup();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelWarmup();
    else scheduleWarmup();
  });
  window.addEventListener('pagehide', cancelWarmup);
  new MutationObserver(() => {
    const width = slotWidth();
    const next = tabs.classList.contains('memo-active') ? width : 0;
    if (next === target) return;
    interacted = true;
    cancelWarmup();
    // Read the visible shape before cancelling so fast reversals stay continuous.
    const style = getComputedStyle(lens);
    const matrix = travel ? new DOMMatrixReadOnly(style.transform) : null;
    const from = matrix ? matrix.m41 : target;
    const fromWidth = travel ? parseFloat(style.width) : width;
    const fromScaleY = matrix ? matrix.m22 : 1;
    const diameter = lens.offsetHeight;
    travel?.cancel();
    target = next;
    if (reduced.matches) { travel = null; return; }
    const fromCenter = from + fromWidth / 2;
    const toCenter = next + width / 2;
    // Pull a thin tail toward the destination, then refill from its outer edge.
    const goesRight = next > 0;
    const wall = goesRight ? next + width : next;
    const wallCenter = w => goesRight ? wall - w / 2 : wall + w / 2;
    const impactCenter = wallCenter(diameter);
    const distance = impactCenter - fromCenter;
    const dropRadius = goesRight
      ? '75% 25% 25% 75% / 50% 50% 50% 50%'
      : '25% 75% 75% 25% / 50% 50% 50% 50%';
    const shape = (center, w, scaleY = 1, radius = '999px') => ({
      width: `${w}px`, borderRadius: radius, easing: 'cubic-bezier(.3,0,.2,1)',
      transform: `translateX(${center - w / 2}px) scaleY(${scaleY})`
    });
    motion.onfinish = null;
    motion.effect.setKeyframes([
      shape(fromCenter, fromWidth, fromScaleY, style.borderRadius),
      { ...shape(wallCenter(width * .86), width * .86, .40, dropRadius), offset: 192 / 640, easing: 'cubic-bezier(.25,.6,.3,1)' },
      // Wall impact flattens horizontally; one continuous back-ease refills it.
      // The slight overshoot stays anchored to the wall and returns only once.
      { ...shape(wallCenter(diameter * .58), diameter * .58, 1.12, dropRadius), offset: 336 / 640, easing: 'cubic-bezier(.32,0,.18,1.42)' },
      shape(toCenter, width)
    ]);
    motion.effect.updateTiming({ duration: 640, easing: 'linear' });
    motion.play();
    travel = motion;
    const current = travel;
    current.onfinish = () => { if (travel === current) travel = null; };
  }).observe(tabs, { attributes: true, attributeFilter: ['class'] });
  tabs.addEventListener('pointermove', event => {
    if (reduced.matches) return;
    cancelAnimationFrame(frame);
    const x = event.clientX;
    frame = requestAnimationFrame(() => {
      const rect = lens.getBoundingClientRect();
      const position = Math.max(0, Math.min(100, (x - rect.left) / rect.width * 100));
      tabs.style.setProperty('--lens-light', `${position}%`);
    });
  }, { passive: true });
  tabs.addEventListener('pointerleave', () => {
    cancelAnimationFrame(frame);
    tabs.style.removeProperty('--lens-light');
  });
  reduced.addEventListener('change', () => {
    if (!reduced.matches) {
      lens.style.willChange = 'transform, width';
      scheduleWarmup();
      return;
    }
    cancelWarmup();
    lens.style.removeProperty('will-change');
    travel?.cancel(); travel = null;
    cancelAnimationFrame(frame);
    tabs.style.removeProperty('--lens-light');
  });
  });
});
