/* 리퀴드글라스 굴절 렌즈.
   요소 크기에 맞는 변위 맵을 만들어 backdrop-filter 로 뒤 화면을 가장자리에서 휘게 합니다.
   작은 표면과 떠 있는 표면에만 적용합니다 (캘린더 전체나 메모 카드 전체에는 쓰지 않음).

   강도 조절: bend = 휘는 정도(px), bezel = 휘는 테두리 폭(px),
             fringe = 무지개 색 번짐(0~0.3), blur = 뒤 화면 흐림(px) */
(() => {
  const LENSES = [
    { selector: '.modal-card, .options-modal-card', bend: 110, bezel: 46, fringe: .16, blur: 5, saturate: 1.7 },
    { selector: '.workspace-tab-indicator', bend: 26, bezel: 15, fringe: .22, blur: 0, saturate: 1.4 },
    { selector: '.memo-zoom-badge', bend: 44, bezel: 15, fringe: .2, blur: 1, saturate: 1.6 },
    { selector: '.toast-notification', bend: 50, bezel: 18, fringe: .2, blur: 2, saturate: 1.6 },
    { selector: '.event-card.is-dragging-card', bend: 60, bezel: 22, fringe: .2, blur: 3, saturate: 1.6 }
  ];
  const NS = 'http://www.w3.org/2000/svg';
  const filters = new Map();
  const tracked = new WeakMap();
  const MAX_FILTERS = 32;
  let defs = null;
  let serial = 0;

  // 모서리가 둥근 사각형 가장자리에서 안쪽 방향으로 밀어내는 법선 맵 (중앙은 변위 0)
  function createMap(width, height, radius, bezel) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    const image = context.createImageData(width, height);
    const data = image.data;
    const halfW = width / 2, halfH = height / 2;
    const r = Math.min(radius, halfW, halfH);
    const depth = Math.min(bezel, halfW, halfH);
    for (let y = 0, i = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i += 4) {
        const px = x + .5 - halfW, py = y + .5 - halfH;
        const qx = Math.abs(px) - halfW + r, qy = Math.abs(py) - halfH + r;
        let nx = 0, ny = 0, inside;
        if (qx > 0 && qy > 0) {
          const length = Math.hypot(qx, qy) || 1;
          nx = qx / length; ny = qy / length; inside = r - length;
        } else if (qx > qy) { nx = 1; inside = r - qx; }
        else { ny = 1; inside = r - qy; }
        const t = Math.max(0, Math.min(1, 1 - inside / depth));
        const force = t * t * t;
        data[i] = 128 - Math.sign(px) * nx * force * 127;
        data[i + 1] = 128 - Math.sign(py) * ny * force * 127;
        data[i + 2] = 128;
        data[i + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
    return canvas.toDataURL('image/png');
  }

  function add(parent, name, attributes) {
    const node = document.createElementNS(NS, name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    parent.append(node);
    return node;
  }

  function getFilter(width, height, radius, lens) {
    const key = [width, height, Math.round(radius), lens.selector].join('|');
    if (filters.has(key)) {
      const hit = filters.get(key);
      filters.delete(key); filters.set(key, hit); // 최근 사용 순서 유지
      return hit.id;
    }
    if (!defs) {
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('aria-hidden', 'true');
      svg.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none';
      defs = add(svg, 'defs', {});
      document.body.append(svg);
    }
    const id = `liquid-refract-${++serial}`;
    const filter = add(defs, 'filter', {
      id, x: 0, y: 0, width, height, filterUnits: 'userSpaceOnUse',
      primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB'
    });
    add(filter, 'feFlood', { 'flood-color': 'rgb(128,128,128)', result: 'neutral' });
    add(filter, 'feImage', { href: createMap(width, height, radius, lens.bezel), x: 0, y: 0, width, height, preserveAspectRatio: 'none', result: 'image' });
    const merge = add(filter, 'feMerge', { result: 'map' });
    add(merge, 'feMergeNode', { in: 'neutral' });
    add(merge, 'feMergeNode', { in: 'image' });
    let source = 'SourceGraphic';
    if (lens.blur) {
      add(filter, 'feGaussianBlur', { in: source, stdDeviation: lens.blur, edgeMode: 'duplicate', result: 'soft' });
      source = 'soft';
    }
    // R/G/B 를 조금씩 다르게 굴절시켜 가장자리에 색수차를 만듭니다.
    const channels = [
      ['r', 1 + lens.fringe, '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0'],
      ['g', 1, '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0'],
      ['b', 1 - lens.fringe, '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0']
    ];
    for (const [name, factor, values] of channels) {
      add(filter, 'feDisplacementMap', { in: source, in2: 'map', scale: lens.bend * factor, xChannelSelector: 'R', yChannelSelector: 'G', result: `${name}-bent` });
      add(filter, 'feColorMatrix', { in: `${name}-bent`, type: 'matrix', values, result: name });
    }
    add(filter, 'feBlend', { in: 'r', in2: 'g', mode: 'screen', result: 'rg' });
    add(filter, 'feBlend', { in: 'rg', in2: 'b', mode: 'screen' });
    filters.set(key, { id, filter });
    if (filters.size > MAX_FILTERS) {
      const [oldKey, old] = filters.entries().next().value;
      old.filter.remove();
      filters.delete(oldKey);
    }
    return id;
  }

  function apply(element, lens) {
    const width = element.offsetWidth, height = element.offsetHeight;
    if (width < 8 || height < 8) return;
    const radius = parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
    const id = getFilter(width, height, radius, lens);
    const value = `url(#${id}) saturate(${lens.saturate})`;
    element.style.setProperty('backdrop-filter', value, 'important');
    element.classList.add('liquid-refracting');
  }

  // 크기가 변하는 모션 중에는 맵을 다시 만들지 않고, 멈춘 뒤 한 번만 갱신합니다.
  const resizeObserver = new ResizeObserver(entries => {
    for (const { target } of entries) {
      const record = tracked.get(target);
      if (!record) continue;
      clearTimeout(record.timer);
      record.timer = setTimeout(() => { if (target.isConnected) apply(target, record.lens); }, 120);
    }
  });

  function track(element) {
    if (tracked.has(element)) return;
    const lens = LENSES.find(item => element.matches(item.selector));
    if (!lens) return;
    tracked.set(element, { lens, timer: 0 });
    apply(element, lens);
    resizeObserver.observe(element);
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!CSS.supports('backdrop-filter', 'url(#a)')) return;
    document.querySelectorAll(LENSES.map(lens => lens.selector).join(',')).forEach(track);
    // 토스트와 드래그 중인 일정 카드는 body 바로 아래에 새로 붙습니다.
    new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) if (node.nodeType === 1) track(node);
        for (const node of record.removedNodes) if (node.nodeType === 1 && tracked.has(node)) {
          clearTimeout(tracked.get(node).timer);
          resizeObserver.unobserve(node);
          tracked.delete(node);
        }
      }
    }).observe(document.body, { childList: true });
  });
})();
