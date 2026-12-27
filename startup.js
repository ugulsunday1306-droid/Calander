/* A bounded startup gate: data initialization remains in the existing app. */
(() => {
  let finished = false;
  let deadline;
  let restoreWorkspace = null;
  const prepareWorkspace = async () => {
    const slider = document.getElementById('view-slider');
    if (!slider || document.hidden || finished) return;
    // Exercise actual navigation styles, including toolbar visibility and inert.
    // Keep data/state untouched and restore synchronously if the deadline expires.
    const wasMemo = slider.classList.contains('show-memo');
    const show = memo => {
      slider.classList.toggle('show-memo', memo);
      slider.dispatchEvent(new Event('workspace-prepare-view'));
    };
    const restore = () => {
      show(wasMemo);
      if (restoreWorkspace === restore) restoreWorkspace = null;
    };
    restoreWorkspace = restore;
    const settle = () => new Promise(resolve => setTimeout(resolve, 650));
    try {
      show(!wasMemo);
      await settle();
      if (finished) return;
      restore();
      await settle();
      if (finished) return;
      performance.mark('workspace-warmup-complete');
    } finally { if (restoreWorkspace === restore) restore(); }
  };
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(deadline);
    restoreWorkspace?.();
    document.querySelector('.app-container')?.removeAttribute('inert');
    const splash = document.getElementById('startup-splash');
    if (!splash) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { splash.remove(); return; }
    const fade = splash.animate([{opacity:1},{opacity:0}], {duration:240,easing:'ease-out'});
    fade.onfinish = () => splash.remove();
    setTimeout(() => splash.remove(), 350);
  };
  // Even if preparation fails, the splash must never trap the user.
  deadline = setTimeout(finish, 3500);
  document.addEventListener('DOMContentLoaded', () => {
    // Wait until all other DOMContentLoaded setup callbacks have completed.
    setTimeout(async () => {
      if (finished) return;
      try {
        document.getElementById('startup-message').textContent = '화면과 애니메이션을 준비하고 있습니다';
        await document.fonts.ready;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        if (finished) return;
        // Separate the two preparations so the larger surface gets a clear run.
        await window.prepareLiquidAnimations?.();
        if (!finished) await prepareWorkspace();
      } catch (error) {
        console.warn('Startup preparation skipped:', error);
      } finally { finish(); }
    }, 0);
  });
})();
