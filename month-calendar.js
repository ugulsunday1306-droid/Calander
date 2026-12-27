/* Month and week are projections of the same state.events records. */
document.addEventListener('DOMContentLoaded', () => {
  const modeToggle = document.getElementById('calendar-mode-toggle');
  modeToggle.classList.add('workspace-tabs');
  const modeLens = document.createElement('span');
  modeLens.className = 'workspace-tab-indicator';
  modeLens.setAttribute('aria-hidden', 'true');
  modeToggle.prepend(modeLens);
  modeToggle.querySelectorAll('button').forEach(button => button.classList.add('workspace-tab'));
  const page = document.getElementById('calendar-view-page');
  const week = page.querySelector('.calendar-wrapper');
  const month = document.createElement('section');
  month.className = 'month-calendar';
  month.hidden = true;
  month.setAttribute('aria-label', '월간 일정 달력');
  page.append(month);
  let active = false;
  let anchor = new Date();
  let cursor = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const expanded = new Set();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let panelMotion = null;
  let rowMotion = null;
  const surface = () => active ? month.querySelector('.month-grid') : week;
  const stopTransition = () => {
    panelMotion?.cancel();
    rowMotion?.cancel(); rowMotion = null;
    panelMotion = null;
  };
  reducedMotion.addEventListener('change', () => { if (reducedMotion.matches) stopTransition(); });
  document.getElementById('btn-goto-memo').addEventListener('click', stopTransition);
  const animatePanel = (before, panel) => {
    if (reducedMotion.matches || !panel) return;
    const after = panel.getBoundingClientRect();
    if (!after.width || !after.height || !before.width || !before.height) return;
    const sx = before.width / after.width;
    const sy = before.height / after.height;
    const dx = before.left - after.left, dy = before.top - after.top;
    // Match the lens rhythm: anticipation, decisive travel, soft arrival.
    // Progress stays monotonic so the panel never pulses past its destination.
    const shape = (progress, offset, easing) => {
      const remaining = 1 - progress;
      return {
        offset, easing,
        transform: `translate(${dx * remaining}px, ${dy * remaining}px) scale(${1 + (sx - 1) * remaining}, ${1 + (sy - 1) * remaining})`
      };
    };
    const frames = [
      shape(0, 0, 'cubic-bezier(.45,0,.85,.65)'),
      shape(.025, .18, 'cubic-bezier(.76,0,.16,1)'),
      shape(.94, .76, 'cubic-bezier(.2,.65,.3,1)'),
      shape(1, 1, 'linear')
    ];
    panelMotion = panel.animate(frames, { duration: 420, easing: 'linear' });
    panelMotion.id = 'calendar-size-smooth';
  };
  const button = (text, className, action) => {
    const el = document.createElement('button');
    el.type = 'button'; el.className = className; el.textContent = text;
    el.addEventListener('click', action);
    return el;
  };
  const monthKey = () => formatDateToString(cursor).slice(0, 7);
  const updateStats = () => {
    const events = state.events.filter(event => event.day.startsWith(monthKey()));
    document.getElementById('stat-total-events').textContent = events.length;
    document.getElementById('stat-total-hours').textContent = `${(events.reduce((sum, event) => sum + getDurationMinutes(event.startTime, event.endTime), 0) / 60).toFixed(1)}h`;
  };
  const chooseDate = date => { anchor = new Date(date.getFullYear(), date.getMonth(), date.getDate()); };
  const insertTemplate = (day, template) => {
    const duration = Number(template.durationMins ?? template.duration);
    if (!Number.isFinite(duration) || duration <= 0) return;
    const end = Math.min(1440, 540 + duration);
    const event = {
      id: 'evt-' + Date.now() + '-' + Math.random().toString(36).slice(2,7),
      title: template.title || '새로운 일정', day, startTime:'09:00',
      endTime: `${String(Math.floor(end/60)).padStart(2,'0')}:${String(end%60).padStart(2,'0')}`,
      category:template.category, description:'빠른 템플릿으로 생성된 일정입니다.'
    };
    state.events.push(event);
    pushToUndoStack({type:'create', event:{...event}});
    expanded.add(day);
    const [y,m,d] = day.split('-').map(Number); chooseDate(new Date(y,m-1,d));
    clearActiveTemplate();
    saveEventsToStorage(); renderEvents();
    showToast(`'${event.title}' 일정이 오전 9시에 등록되었습니다.`, true);
  };
  const refresh = () => {
    if (!active) return;
    const previousGrid = month.querySelector('.month-grid');
    const previousRows = previousGrid?.dataset.month === monthKey() && previousGrid.getBoundingClientRect().height > 0
      ? getComputedStyle(previousGrid).gridTemplateRows.split(' ').map(parseFloat) : null;
    rowMotion?.cancel(); rowMotion = null;
    const focused = month.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null;
    const title = cursor.toLocaleDateString('ko-KR', {year:'numeric', month:'long'});
    document.getElementById('current-month').textContent = title;
    document.getElementById('current-week-range').textContent = '월간 일정';
    updateStats();
    month.replaceChildren();
    const heading = document.createElement('div');
    heading.className = 'month-heading';
    const name = document.createElement('h2'); name.textContent = title;
    const hint = document.createElement('span'); hint.textContent = '날짜를 눌러 추가 · 클릭하여 수정 · 드래그하여 날짜 이동';
    heading.append(name, hint); month.append(heading);
    const weekdays = document.createElement('div'); weekdays.className = 'month-weekdays';
    ['월','화','수','목','금','토','일'].forEach(day => {
      const label = document.createElement('span'); label.textContent = day; weekdays.append(label);
    });
    month.append(weekdays);
    const grid = document.createElement('div'); grid.className = 'month-grid';
    const first = getMonday(cursor);
    const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    const count = Math.ceil(((cursor.getDay() + 6) % 7 + daysInMonth) / 7) * 7;
    const today = formatDateToString(new Date());
    const categories = new Set([...document.querySelectorAll('.cat-checkbox:checked')].map(el => el.value));
    const query = document.getElementById('search-input').value.toLowerCase().trim();
    const byDay = new Map();
    for (const event of state.events) {
      if (!categories.has(event.category) || (query && !`${event.title} ${event.description || ''}`.toLowerCase().includes(query))) continue;
      if (!byDay.has(event.day)) byDay.set(event.day, []);
      byDay.get(event.day).push(event);
    }
    for (let i = 0; i < count; i++) {
      const date = new Date(first); date.setDate(first.getDate() + i);
      const key = formatDateToString(date);
      const cell = document.createElement('div'); cell.className = 'month-day'; cell.dataset.date = key;
      cell.classList.toggle('outside-month', date.getMonth() !== cursor.getMonth());
      cell.classList.toggle('month-today', key === today);
      const add = () => {
        chooseDate(date);
        if (state.activeTemplate) { insertTemplate(key, state.activeTemplate); return; }
        openCreateModal(key, '09:00', '10:00');
      };
      const dayButton = button('', 'month-day-add', add);
      const number = document.createElement('span'); number.className = 'month-date-number'; number.textContent = date.getDate();
      dayButton.append(number);
      if (key === today || date.getMonth() !== cursor.getMonth()) {
        const badge = document.createElement('span'); badge.className = 'month-date-label';
        badge.textContent = key === today ? '오늘' : date < cursor ? '지난달' : '다음달';
        dayButton.append(badge);
      }
      dayButton.setAttribute('aria-label', `${formatDateToKorean(key)} 일정 추가`);
      dayButton.dataset.focusKey = `day-${key}`;
      if (key === today) dayButton.setAttribute('aria-current', 'date');
      const plus = document.createElement('span'); plus.textContent = '+'; plus.setAttribute('aria-hidden','true'); dayButton.append(plus);
      cell.append(dayButton);
      const events = (byDay.get(key) || []).sort((a,b) => a.startTime.localeCompare(b.startTime) || a.endTime.localeCompare(b.endTime) || a.id.localeCompare(b.id));
      for (const event of expanded.has(key) ? events : events.slice(0, 4)) {
        const entry = button('', 'month-event', () => { chooseDate(date); openEditModal(event); });
        entry.dataset.focusKey = `event-${event.id}`;
        entry.dataset.eventId = event.id;
        entry.addEventListener('contextmenu', click => {
          click.preventDefault(); click.stopPropagation();
          const current = state.events.find(item => item.id === event.id);
          if (!current) return;
          pushToUndoStack({ type: 'delete', event: { ...current } });
          state.events = state.events.filter(item => item.id !== current.id);
          saveEventsToStorage();
          renderEvents();
          showToast(`'${current.title}' 일정이 삭제되었습니다.`, true);
        });
        entry.style.setProperty('--month-event-color', getCategoryColor(event.category));
        entry.title = `${event.startTime}–${event.endTime} ${event.title}${event.description ? '\n' + event.description : ''}\n우클릭: 삭제 · Ctrl+Z: 실행 취소`;
        const time = document.createElement('span'); time.className = 'month-event-time'; time.textContent = `${event.startTime}–${event.endTime}`;
        const label = document.createElement('span'); label.className = 'month-event-title'; label.textContent = event.title;
        entry.append(time, label); cell.append(entry);
      }
      if (events.length > 4) {
        const more = button(expanded.has(key) ? '접기' : `+${events.length - 4}개 더보기`, 'month-more', () => {
          chooseDate(date);
          if (expanded.has(key)) expanded.delete(key); else expanded.add(key);
          refresh();
        });
        more.dataset.focusKey = `more-${key}`;
        more.setAttribute('aria-expanded', String(expanded.has(key))); cell.append(more);
      }
      cell.addEventListener('click', event => { if (event.target === cell) add(); });
      grid.append(cell);
    }
    month.append(grid);
    grid.dataset.month = monthKey();
    const nextRows = getComputedStyle(grid).gridTemplateRows.split(' ').map(parseFloat);
    if (!reducedMotion.matches && previousRows?.length === nextRows.length &&
        previousRows.every(Number.isFinite) && nextRows.every(Number.isFinite) &&
        nextRows.some((height, index) => Math.abs(height - previousRows[index]) > .5)) {
      // Animate the actual row heights: dates below slide with the growing row,
      // while type and cards keep their natural proportions.
      const rowFrame = (progress, offset, easing) => ({
        offset, easing,
        gridTemplateRows: nextRows.map((height, index) => `${previousRows[index] + (height - previousRows[index]) * progress}px`).join(' ')
      });
      grid.classList.add('month-rows-changing');
      const motion = grid.animate([
        rowFrame(0, 0, 'cubic-bezier(.45,0,.85,.65)'),
        rowFrame(.025, .18, 'cubic-bezier(.76,0,.16,1)'),
        rowFrame(.94, .76, 'cubic-bezier(.2,.65,.3,1)'),
        rowFrame(1, 1, 'linear')
      ], { duration: 420, easing: 'linear' });
      rowMotion = motion; motion.id = 'month-row-resize';
      const finish = () => {
        grid.classList.remove('month-rows-changing');
        if (rowMotion === motion) rowMotion = null;
      };
      motion.onfinish = finish; motion.oncancel = finish;
    }
    if (focused) [...month.querySelectorAll('[data-focus-key]')].find(el => el.dataset.focusKey === focused)?.focus({preventScroll:true});
  };
  // Pointer-driven ghost keeps the real card in layout until a valid drop.
  let drag = null;
  let suppressClick = false;
  month.addEventListener('click', event => {
    if (suppressClick) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, true);
  const targetDay = (x, y) => {
    const cell = document.elementFromPoint(x, y)?.closest('.month-day');
    return cell && month.contains(cell) ? cell : null;
  };
  const endDrag = (commit = false) => {
    const d = drag;
    if (!d) return;
    drag = null;
    cancelAnimationFrame(d.frame);
    d.source.classList.remove('month-drag-source');
    d.target?.classList.remove('month-drop-target');
    d.ghost?.remove();
    if (!d.started) return;
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 0);
    const current = state.events.find(item => item.id === d.id);
    const day = commit && d.target?.dataset.date;
    if (!current || !day || day === current.day) return;
    pushToUndoStack({ type: 'reschedule', id: current.id, previousDay: current.day });
    current.day = day;
    const [year, mo, date] = day.split('-').map(Number);
    chooseDate(new Date(year, mo - 1, date));
    expanded.add(day); // Keep the moved card visible even in a full day.
    saveEventsToStorage();
    renderEvents();
    const placed = [...month.querySelectorAll('.month-event')].find(el => el.dataset.eventId === d.id);
    if (placed && !reducedMotion.matches) placed.animate([
      { transform:'scale(.56, .78)', borderRadius:'24px', offset:0, easing:'cubic-bezier(.2,.7,.2,1.4)' },
      { transform:'scale(1.08, 1.12)', borderRadius:'12px', offset:.65, easing:'cubic-bezier(.25,.7,.25,1)' },
      { transform:'scale(1)', borderRadius:'7px', offset:1 }
    ], {duration:380});
    showToast('일정을 다른 날짜로 옮겼습니다. Ctrl+Z로 되돌릴 수 있습니다.');
  };
  month.addEventListener('pointerdown', event => {
    const source = event.target.closest('.month-event');
    if (!source || event.button !== 0 || !event.isPrimary) return;
    endDrag();
    drag = { source, id:source.dataset.eventId, pointer:event.pointerId,
      startX:event.clientX, startY:event.clientY, x:event.clientX, y:event.clientY, started:false };
  });
  window.addEventListener('pointermove', event => {
    const d = drag;
    if (!d || event.pointerId !== d.pointer) return;
    d.x = event.clientX; d.y = event.clientY;
    if (!d.started && Math.hypot(d.x-d.startX,d.y-d.startY) < 6) return;
    event.preventDefault();
    if (d.started) return;
    d.started = true;
    const rect = d.source.getBoundingClientRect();
    const ghost = document.createElement('div'); ghost.className = 'month-drag-ghost';
    ghost.setAttribute('aria-hidden','true');
    ghost.style.width = `${rect.width}px`;
    const skin = d.source.cloneNode(true); skin.removeAttribute('data-focus-key'); skin.tabIndex = -1;
    ghost.append(skin); document.body.append(ghost); d.ghost = ghost;
    d.source.classList.add('month-drag-source');
    if (!reducedMotion.matches) skin.animate([
      {transform:'scale(1)', borderRadius:'7px'},
      {transform:'scale(.48, 1.08)', borderRadius:'28px', offset:.55},
      {transform:'scale(.64, .88)', borderRadius:'24px'}
    ], {duration:300, easing:'cubic-bezier(.22,.8,.25,1)', fill:'forwards'});
    const tick = () => {
      if (drag !== d) return;
      ghost.style.left = `${d.x-rect.width/2}px`; ghost.style.top = `${d.y-rect.height/2}px`;
      const bounds = month.getBoundingClientRect();
      if (d.x >= bounds.left && d.x <= bounds.right && d.y >= bounds.top && d.y <= bounds.bottom) {
        const delta = d.y < bounds.top+44 ? -9 : d.y > bounds.bottom-44 ? 9 : 0;
        if (delta) month.scrollTop += delta;
      }
      const target = targetDay(d.x,d.y);
      if (target !== d.target) { d.target?.classList.remove('month-drop-target'); target?.classList.add('month-drop-target'); d.target = target; }
      d.frame = requestAnimationFrame(tick);
    };
    tick();
  }, {passive:false});
  window.addEventListener('pointerup', event => {
    if (drag?.pointer !== event.pointerId) return;
    if (drag.started) { drag.target?.classList.remove('month-drop-target'); drag.target = targetDay(event.clientX,event.clientY); }
    endDrag(true);
  });
  window.addEventListener('pointercancel', () => endDrag());
  window.addEventListener('blur', () => endDrag());
  window.addEventListener('keydown', event => { if (event.key === 'Escape' && drag) { event.preventDefault(); endDrag(); } });
  document.getElementById('btn-goto-memo').addEventListener('click', () => endDrag());
  const setMode = next => {
    endDrag();
    if (active === next) return;
    const before = surface().getBoundingClientRect();
    stopTransition();
    active = next;
    modeToggle.classList.toggle('memo-active', active);
    if (active) {
      const dates = getCurrentWeekDates();
      const now = formatDateToString(new Date());
      anchor = dates.some(date => formatDateToString(date) === now) ? new Date() : dates[3];
      cursor = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    } else {
      state.currentWeekStart = getMonday(anchor);
    }
    expanded.clear();
    week.hidden = active; month.hidden = !active;
    document.getElementById('calendar-week-btn').setAttribute('aria-pressed', String(!active));
    document.getElementById('calendar-month-btn').setAttribute('aria-pressed', String(active));
    document.getElementById('prev-week-btn').setAttribute('aria-label', active ? '이전 달' : '이전 주');
    document.getElementById('next-week-btn').setAttribute('aria-label', active ? '다음 달' : '다음 주');
    document.getElementById('prev-week-btn').title = active ? '이전 달' : '이전 주';
    document.getElementById('next-week-btn').title = active ? '다음 달' : '다음 주';
    document.querySelector('.workspace-context').textContent = active ? '한 달의 흐름을 한눈에' : '한 주의 흐름을 한눈에';
    document.querySelector('#stat-total-events + .stat-label').textContent = active ? '이번 달 일정' : '이번 주 일정';
    if (active) refresh(); else renderCurrentWeek();
    animatePanel(before, surface());
  };
  window.monthCalendar = {
    get active() { return active; }, refresh, updateStats,
    previewTemplate(x, y) {
      month.querySelectorAll('.month-drop-target').forEach(el => el.classList.remove('month-drop-target'));
      if (active && Number.isFinite(x)) targetDay(x,y)?.classList.add('month-drop-target');
    },
    dropTemplate(x, y, template) {
      const cell = active && targetDay(x,y);
      this.previewTemplate();
      if (cell && template) insertTemplate(cell.dataset.date, template);
    },
    navigate(delta) {
      cursor = new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1);
      anchor = new Date(cursor); expanded.clear(); refresh(); month.scrollTop = 0;
    },
    today() { anchor = new Date(); cursor = new Date(anchor.getFullYear(), anchor.getMonth(), 1); expanded.clear(); refresh(); month.scrollTop = 0; }
  };
  document.getElementById('calendar-week-btn').addEventListener('click', () => setMode(false));
  document.getElementById('calendar-month-btn').addEventListener('click', () => setMode(true));
});
