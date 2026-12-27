/* Presentation layer. Existing controls retain their original event handlers. */
document.addEventListener('DOMContentLoaded', () => {
  const $ = (selector) => document.querySelector(selector);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const sidebar = $('.sidebar');
  const main = $('.main-content');
  const slider = $('#view-slider');
  const calendar = $('#calendar-view-page');
  const memo = $('#memo-view-page');
  const scroll = $('#calendar-body-scroll');
  $('#search-input').setAttribute('aria-label', '일정 검색');
  $('#close-options-modal-btn').setAttribute('aria-label', '환경설정 닫기');
  $('#close-modal-btn').setAttribute('aria-label', '일정 편집 닫기');

  // Keep navigation and settings reachable while only the middle section scrolls.
  const sidebarBody = document.createElement('div');
  sidebarBody.className = 'sidebar-body';
  const settings = $('#btn-open-options').parentElement;
  settings.classList.add('sidebar-settings');
  const footer = $('.sidebar-footer');
  for (const section of [...sidebar.querySelectorAll(':scope > .nav-section')]) {
    if (section !== settings) sidebarBody.append(section);
  }
  sidebar.insertBefore(sidebarBody, footer);
  sidebar.append(settings);
  const alarmTest = $('#test-alarm-btn');
  const alarmWrapper = alarmTest.parentElement;
  const alarmSection = document.createElement('div');
  alarmSection.className = 'options-section';
  alarmSection.append(alarmTest);
  alarmWrapper.remove();
  $('.options-modal-body').append(alarmSection);
  footer.querySelector('.drag-hint').remove();

  const templates = $('.quick-templates-section');
  const templateHeading = templates.querySelector('.section-header-inline');
  const toggle = document.createElement('button');
  toggle.className = 'template-disclosure';
  toggle.type = 'button';
  toggle.innerHTML = '<span>빠른 템플릿</span><span class="disclosure-chevron" aria-hidden="true">⌄</span>';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', 'template-disclosure-body');
  templateHeading.replaceWith(toggle);
  const templateBody = document.createElement('div');
  templateBody.id = 'template-disclosure-body';
  templateBody.className = 'template-disclosure-body';
  const templateInner = document.createElement('div');
  for (const child of [...templates.children]) if (child !== toggle) templateInner.append(child);
  templateBody.append(templateInner);
  templates.append(templateBody);
  templateBody.inert = true;
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    templateBody.inert = !open;
    templates.classList.toggle('templates-open', open);
    if (!open) clearActiveTemplate();
  });

  // Reuse the real view controls rather than introducing a second navigation state.
  const toolbar = document.createElement('header');
  toolbar.className = 'workspace-toolbar';
  const tabs = document.createElement('div');
  tabs.className = 'workspace-tabs';
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', '작업 공간');
  const tabCalendar = $('#btn-goto-calendar');
  const tabMemo = $('#btn-goto-memo');
  const viewTabs = [tabCalendar, tabMemo];
  for (const [index, tab] of viewTabs.entries()) {
    tab.className = 'workspace-tab';
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', index ? memo.id : calendar.id);
    tab.innerHTML = index ? '<i data-lucide="layout-dashboard"></i><span>메모 보드</span>' : '<i data-lucide="calendar-days"></i><span>캘린더</span>';
    tabs.append(tab);
  }
  const indicator = document.createElement('span');
  indicator.className = 'workspace-tab-indicator';
  indicator.setAttribute('aria-hidden', 'true');
  tabs.prepend(indicator);
  const tools = document.createElement('div');
  tools.className = 'workspace-tools';
  tools.innerHTML = '<span class="workspace-context">한 주의 흐름을 한눈에</span><div id="calendar-mode-toggle" role="group" aria-label="일정 보기"><button type="button" id="calendar-week-btn" aria-pressed="true">주간 일정</button><button type="button" id="calendar-month-btn" aria-pressed="false">월간 일정</button></div>';
  toolbar.append(tabs, tools);
  main.prepend(toolbar);

  const syncView = () => {
    const isMemo = slider.classList.contains('show-memo');
    tabs.classList.toggle('memo-active', isMemo);
    viewTabs.forEach((tab, index) => {
      const active = index === Number(isMemo);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    calendar.inert = isMemo;
    memo.inert = !isMemo;
    calendar.setAttribute('aria-hidden', String(isMemo));
    memo.setAttribute('aria-hidden', String(!isMemo));
    $('#calendar-mode-toggle').hidden = isMemo;
    $('.workspace-context').textContent = isMemo ? '생각을 펼쳐 두는 공간' : window.monthCalendar?.active ? '한 달의 흐름을 한눈에' : '한 주의 흐름을 한눈에';
  };
  calendar.setAttribute('role', 'tabpanel');
  memo.setAttribute('role', 'tabpanel');
  calendar.setAttribute('aria-labelledby', tabCalendar.id);
  memo.setAttribute('aria-labelledby', tabMemo.id);
  viewTabs.forEach(tab => tab.addEventListener('click', syncView));
  // Startup exercises the same visibility/inert/layout path without user clicks.
  slider.addEventListener('workspace-prepare-view', syncView);
  tabs.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - viewTabs.indexOf(document.activeElement);
    viewTabs[next].click();
    viewTabs[next].focus();
  });
  syncView();

  let fitEnabled = true;
  const fitWeek = () => {
    if (!fitEnabled || scroll.clientWidth === 0) return;
    const nextWidth = Math.max(90, Math.floor((scroll.clientWidth - 70) / 7 * 100) / 100);
    if (Math.abs(COL_WIDTH - nextWidth) > .01) {
      COL_WIDTH = nextWidth;
      document.documentElement.style.setProperty('--col-width', `${COL_WIDTH}px`);
    }
    scroll.scrollLeft = 0;
  };
  $('#calendar-week-btn').addEventListener('click', () => { fitEnabled = true; requestAnimationFrame(fitWeek); });
  scroll.addEventListener('wheel', event => { if (event.ctrlKey) fitEnabled = false; }, { passive: true });
  let fitFrame = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(fitFrame);
    fitFrame = requestAnimationFrame(fitWeek);
  }).observe(scroll);
  fitWeek();

  // A minute marker follows the displayed week and the user's existing zoom.
  const nowLine = document.createElement('div');
  nowLine.className = 'calendar-now-line';
  nowLine.innerHTML = '<span></span>';
  $('.calendar-body-relative').append(nowLine);
  const updateNow = () => {
    const now = new Date();
    const today = formatDateToString(now);
    const column = [...document.querySelectorAll('.day-header-cell')].findIndex(el => el.dataset.date === today);
    nowLine.hidden = column < 0;
    if (column < 0) return;
    nowLine.style.top = `${((now.getHours() - START_HOUR) * 6 + now.getMinutes() / 10) * SLOT_HEIGHT}px`;
    nowLine.style.left = `calc(70px + var(--col-width) * ${column})`;
    nowLine.style.width = 'var(--col-width)';
    const label = now.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
    nowLine.firstElementChild.textContent = label;
    nowLine.setAttribute('aria-label', `현재 시각 ${label}`);
  };
  new MutationObserver(updateNow).observe($('#calendar-header'), { subtree: true, attributes: true, attributeFilter: ['data-date'] });
  new MutationObserver(updateNow).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
  setInterval(() => { if (!document.hidden) updateNow(); }, 30000);
  document.addEventListener('visibilitychange', updateNow);
  updateNow();

  // Gather each memo's existing controls into a single compact tray.
  const arrangeMemoTools = () => {
    document.querySelectorAll('.memo-item:not([data-tools-arranged])').forEach(card => {
      card.dataset.toolsArranged = 'true';
      const layer = card.querySelector('.memo-item-layer-bar');
      const colors = card.querySelector('.memo-color-bar');
      if (!layer) return;
      const tray = document.createElement('div');
      tray.className = 'memo-tool-tray';
      tray.setAttribute('role', 'group');
      tray.setAttribute('aria-label', '메모 색상과 순서');
      tray.addEventListener('mousedown', event => event.stopPropagation());
      tray.addEventListener('dblclick', event => event.stopPropagation());
      tray.append(layer);
      if (colors) tray.append(colors);
      tray.querySelectorAll('.memo-color-dot').forEach((dot, index) => {
        dot.setAttribute('role', 'button');
        dot.tabIndex = 0;
        dot.setAttribute('aria-label', dot.title || `메모 색상 ${index + 1}`);
        dot.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); dot.click(); }
        });
      });
      card.append(tray);
    });
  };
  new MutationObserver(arrangeMemoTools).observe($('#memo-canvas-viewport'), { childList: true });
  arrangeMemoTools();

  // Short, interruptible feedback. No pointer tracking or perpetual animation.
  const pressFeedback = event => {
    if (reduced.matches || document.body.classList.contains('memo-interacting')) return;
    const control = event.target.closest('button:not(:disabled), .cat-checkbox, .theme-btn, .memo-color-dot');
    if (!control || control.classList.contains('workspace-tab')) return;
    control.getAnimations().filter(animation => animation.id === 'workspace-press').forEach(animation => animation.cancel());
    const animation = control.animate([
      { scale: '1 1' },
      { scale: '1.025 .94', offset: .20, easing: 'ease-out' },
      { scale: '.985 1.04', offset: .52, easing: 'ease-in-out' },
      { scale: '1.008 .988', offset: .78, easing: 'ease-out' },
      { scale: '1 1' }
    ], { duration: 420, easing: 'linear' });
    animation.id = 'workspace-press';
  };
  document.addEventListener('pointerdown', event => {
    if (event.button === 0) pressFeedback(event);
  });
  document.addEventListener('keydown', event => {
    if (!event.repeat && (event.key === 'Enter' || event.key === ' ')) pressFeedback(event);
  });
  reduced.addEventListener('change', () => {
    if (reduced.matches) document.getAnimations().filter(animation => animation.id === 'workspace-press').forEach(animation => animation.cancel());
  });
  if (window.lucide) window.lucide.createIcons();
});
