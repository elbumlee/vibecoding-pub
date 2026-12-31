/*
 * design-edit.js — 시안 화면에서 직접 옮기고, 크기와 색을 바꾸고, 메모하는 도구 (/디자인 시안 전용)
 *
 * 넣는 법: 시안 HTML의 body 맨 끝에 이 파일 내용을 script로 넣는다. 앱 코드에는 넣지 않는다.
 * 쓰는 법: 오른쪽 가장자리 "수정" → 요소를 끌어 옮기기 / 모서리를 끌어 크기 바꾸기 / "색"에서 고르기 → "복사" → 채팅에 붙여넣기
 *
 * data-part="저장 버튼" 처럼 이름을 붙인 요소는 그 이름으로 기록된다.
 * 캔버스(3D) 속 물체도 옮기게 하려면 시안에서 아래처럼 등록한다:
 *   window.designParts = [{
 *     name: '화분', rect: () => ({ left, top, width, height }), set: ({ dx, dy, scale }) => {},
 *     colors: () => [{ label: '화분', token: '--pot-a' }],   // 바꿀 수 있는 색 (CSS 변수 이름)
 *   }]
 * 색이 바뀌면 window에 'designchange' 이벤트가 온다. 3D 장면은 이때 CSS 변수를 다시 읽어 칠한다.
 */
(() => {
  if (window.__designEdit) return;
  window.__designEdit = true;

  const SNAP = 6;
  const MIN = 24;
  const TOUCH = 44; // 손가락으로 누르기 편한 최소 크기
  const parts = new Map(); // 요소 → 부품
  const tokens = new Map(); // CSS 변수 → { from, to, sig, by }  ('같은 색 모두' 바꾸기)
  const undo = [];
  let on = false, sel = null, drag = null, copied = true;

  /* ── 화면 도구 ── */
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      * { box-sizing: border-box; font: 600 15px/1.4 system-ui, sans-serif; }
      [hidden] { display: none !important; }
      button { min-height: 44px; min-width: 44px; padding: 0 14px; border: 0; border-radius: 8px; background: #1b1b1b; color: #fff; cursor: pointer; white-space: nowrap; }
      button.sub { background: #ececec; color: #1b1b1b; }
      button:focus-visible, textarea:focus-visible { outline: 3px solid #ff5a1f; outline-offset: 2px; }
      .glass { position: fixed; inset: 0; pointer-events: auto; touch-action: none; cursor: default; }
      /* 앱의 상단바·하단 메뉴를 가리지 않도록 오른쪽 가장자리 가운데에 둔다 */
      .edge { position: fixed; right: 0; top: 50%; transform: translateY(-50%); display: flex; flex-direction: column; align-items: flex-end; gap: 6px; pointer-events: auto; }
      .edge button { border-radius: 8px 0 0 8px; box-shadow: 0 0 0 1px rgba(255,255,255,.45), 0 2px 10px rgba(0,0,0,.25); }
      .copybox { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(420px, calc(100vw - 24px)); padding: 16px; border-radius: 12px; background: #fff; color: #1b1b1b; box-shadow: 0 8px 34px rgba(0,0,0,.4); pointer-events: auto; }
      .copybox p { margin: 0 0 8px; } .copybox textarea { width: 100%; height: 180px; user-select: text; -webkit-user-select: text; }
      .hint { padding: 8px 12px; border-radius: 8px 0 0 8px; background: #ff5a1f; color: #1b1b1b; pointer-events: none; }
      .dock { position: fixed; left: 50%; transform: translateX(-50%); width: max-content; max-width: calc(100vw - 16px); padding: 10px; border-radius: 12px; background: #fff; color: #1b1b1b; box-shadow: 0 8px 34px rgba(0,0,0,.32); pointer-events: auto; }
      .dock.top { top: 8px; } .dock.bottom { bottom: 8px; }
      .dock p { margin: 0 4px 8px; } .dock p span { font-weight: 400; margin-left: 6px; } .dock .warn { color: #a63a00; }
      .row { display: flex; flex-wrap: wrap; gap: 6px; }
      textarea { display: block; width: min(340px, calc(100vw - 40px)); height: 80px; margin-bottom: 8px; padding: 10px; border: 1px solid #999; border-radius: 8px; font-size: 16px; font-weight: 400; }
      .color { width: min(354px, calc(100vw - 36px)); }
      .dock.painting { max-height: 72vh; overflow: auto; overscroll-behavior: contain; }
      .dock.painting .row.main, .dock.painting textarea { display: none; }
      .dock.left { left: 8px; transform: translateY(-50%); top: 50%; } .dock.right { left: auto; right: 130px; transform: translateY(-50%); top: 50%; }
      .color .row { margin-bottom: 8px; align-items: center; }
      .color button[aria-pressed=true] { background: #1b1b1b; color: #fff; }
      .color small { display: block; margin: 0 2px 4px; font-size: 14px; font-weight: 400; }
      .chart { display: grid; grid-template-columns: repeat(13, 1fr); gap: 2px; margin-bottom: 8px; }
      .swatches { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 8px; max-height: 68px; overflow: auto; }
      .chart button, .swatches button { min-width: 0; min-height: 0; padding: 0; border-radius: 3px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.18); }
      .chart button { height: 25px; } .swatches button { width: 32px; height: 32px; }
      .chart button.now, .swatches button.now { outline: 3px solid #ff5a1f; outline-offset: 1px; z-index: 1; position: relative; }
      input[type=color] { width: 52px; height: 44px; padding: 2px; border: 1px solid #999; border-radius: 8px; background: #fff; cursor: pointer; }
      input[type=text] { width: 104px; height: 44px; padding: 0 10px; border: 1px solid #999; border-radius: 8px; font-size: 16px; font-weight: 400; }
      .read { margin: 0 2px 8px !important; font-weight: 400; }
      .color .row:last-child { margin-bottom: 0; } .read.bad { color: #a63a00; font-weight: 600; }
      .hover, .frame { position: fixed; pointer-events: none; }
      .hover { outline: 2px dashed #ff5a1f; } .frame { outline: 2px solid #ff5a1f; box-shadow: 0 0 0 3px rgba(255,255,255,.7); }
      .h { position: absolute; width: 30px; height: 30px; margin: -15px; pointer-events: auto; touch-action: none; }
      .h::after { content: ""; position: absolute; inset: 8px; border: 2px solid #ff5a1f; border-radius: 3px; background: #fff; }
      .line { position: fixed; background: #ff5a1f; pointer-events: none; } .line.x { top: 0; bottom: 0; width: 1px; } .line.y { left: 0; right: 0; height: 1px; }
    </style>
    <div class="glass" hidden></div><div class="hover" hidden></div><div class="line x" hidden></div><div class="line y" hidden></div>
    <div class="frame" hidden></div>
    <div class="dock" role="toolbar" aria-label="선택한 요소 수정" hidden>
      <p><b></b><span class="size"></span><span class="warn" hidden>누르기엔 작아요</span></p>
      <textarea aria-label="메모" placeholder="예: 색을 더 차분하게" hidden></textarea>
      <div class="color" hidden>
        <div class="row slots"></div>
        <small>이 시안에서 쓰는 색</small><div class="swatches"></div>
        <small>색상표</small><div class="chart"></div>
        <div class="row"><input type="color" aria-label="직접 고르기"><input type="text" aria-label="색 번호" maxlength="7" spellcheck="false"><button class="sub" data-a="drop">화면에서 집기</button></div>
        <div class="row scope"><button class="sub" data-a="here">여기만</button><button class="sub" data-a="all">같은 색 모두</button></div>
        <p class="read" role="status"></p>
        <div class="row"><button class="sub" data-a="fix" hidden>글자색 맞추기</button><button class="sub" data-a="uncolor">원래 색</button><button class="sub" data-a="undo2">되돌리기</button><button data-a="done">색 고르기 끝</button></div>
      </div>
      <div class="row main"><button class="sub" data-a="color">색</button><button class="sub" data-a="font-" aria-label="글자 작게">글자 −</button><button class="sub" data-a="font+" aria-label="글자 크게">글자 +</button><button class="sub" data-a="parent">묶음 선택</button><button class="sub" data-a="memo">메모</button><button class="sub" data-a="reset">원래대로</button></div>
    </div>
    <div class="copybox" role="dialog" aria-label="복사할 내용" hidden>
      <p>아래 내용을 복사해 채팅에 붙여넣으세요</p><textarea readonly aria-label="복사할 내용"></textarea>
      <div class="row"><button class="sub" data-a="selectall">모두 선택</button><button data-a="closebox">닫기</button></div>
    </div>
    <div class="edge"><span class="hint" hidden>바꿀 곳을<br>눌러서 끄세요</span><button data-a="copy" hidden></button><button data-a="undo" hidden>되돌리기</button><button data-a="toggle" aria-pressed="false">수정</button></div>`;
  document.body.append(host);

  const $ = (s) => root.querySelector(s);
  const glass = $('.glass'), hover = $('.hover'), frame = $('.frame'), dock = $('.dock'), edge = $('.edge'), memo = $('.dock textarea'), box2 = $('.copybox');
  const act = (name) => $(`[data-a="${name}"]`);
  ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].forEach((d) => {
    const h = document.createElement('i');
    h.className = 'h'; h.dataset.d = d;
    h.style.cssText = `left:${d.includes('w') ? 0 : d.includes('e') ? 100 : 50}%;top:${d.includes('n') ? 0 : d.includes('s') ? 100 : 50}%;cursor:${d}-resize`;
    frame.append(h);
  });

  /* ── 부품: 화면 요소와 3D 물체를 같은 방식으로 다룬다 ── */
  const KEYS = ['translate', 'width', 'height', 'maxWidth', 'maxHeight', 'minWidth', 'minHeight', 'flex', 'fontSize', 'boxSizing', 'display', 'transition'];
  const nameOf = (el) => {
    if (el.dataset.part) return el.dataset.part;
    const label = (el.getAttribute('aria-label') || el.alt || el.innerText || '').trim().replace(/\s+/g, ' ');
    return label ? `"${label.slice(0, 30)}"` : `이름 없는 ${el.tagName.toLowerCase()}`;
  };
  const isText = (el, cs) => !!el.innerText?.trim() && cs.backgroundColor === 'rgba(0, 0, 0, 0)' && cs.backgroundImage === 'none'
    && cs.borderStyle === 'none' && !el.matches('button,a,input,select,textarea') && !el.querySelector('button,input,select,textarea,img,svg,canvas');
  const fresh = () => ({ dx: 0, dy: 0, w: null, h: null, font: null, scale: 1, memo: '', colors: {} });

  function partOf(target) {
    if (parts.has(target)) return parts.get(target);
    const p = { target, state: fresh(), from: null };
    if (target instanceof Element) {
      const cs = getComputedStyle(target), inline = {};
      KEYS.forEach((k) => { inline[k] = target.style[k]; });
      const size = target.getBoundingClientRect();
      const base = (cs.translate === 'none' ? '0 0' : cs.translate).split(' ').map((v, i) => (v.endsWith('%') ? parseFloat(v) / 100 * (i ? size.height : size.width) : parseFloat(v) || 0));
      Object.assign(p, {
        name: nameOf(target), kind: isText(target, cs) ? 'text' : 'box', font: parseFloat(cs.fontSize), press: target.matches('button,a,input,select,[role=button],[role=tab]'),
        rect: () => target.getBoundingClientRect(),
        apply(s) {
          const st = target.style;
          KEYS.forEach((k) => { st[k] = inline[k]; });
          if (!changed(s)) return;
          st.transition = 'none';
          if (cs.display === 'inline') st.display = 'inline-block';
          if (s.dx || s.dy) st.translate = `${base[0] + s.dx}px ${(base[1] || 0) + s.dy}px`;
          if (s.w !== null || s.h !== null) { st.boxSizing = 'border-box'; st.flex = 'none'; }
          if (s.w !== null) { st.width = `${s.w}px`; st.maxWidth = 'none'; st.minWidth = '0'; }
          if (s.h !== null) { st.height = `${s.h}px`; st.maxHeight = 'none'; st.minHeight = '0'; }
          if (s.font !== null) st.fontSize = `${s.font}px`;
        },
      });
    } else {
      Object.assign(p, { name: target.name, kind: 'scene', rect: () => target.rect(), apply: (s) => target.set({ dx: s.dx, dy: s.dy, scale: s.scale }) });
    }
    parts.set(target, p);
    return p;
  }
  const changed = (s) => s.dx || s.dy || s.w !== null || s.h !== null || s.font !== null || s.scale !== 1;
  const touched = () => [...parts.values()].filter((p) => changed(p.state) || p.state.memo || Object.keys(p.state.colors).length);
  const has = (r, x, y) => x >= r.left && x <= r.left + r.width && y >= r.top && y <= r.top + r.height;
  const seen = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };

  function pick(x, y) {
    glass.style.pointerEvents = 'none';
    const hit = document.elementFromPoint(x, y);
    glass.style.pointerEvents = '';
    const found = [];
    if (hit && !hit.matches('html,body,canvas')) {
      const el = hit.closest('[data-part]') || hit.closest('button,a,input,select,textarea,img,svg') || hit, r = el.getBoundingClientRect();
      if (el.dataset?.part || r.width * r.height < innerWidth * innerHeight * .6) found.push(el);
    }
    // 눌리지 않게 만든 글자도 옮길 수 있어야 한다
    document.querySelectorAll('[data-part]').forEach((el) => { if (getComputedStyle(el).pointerEvents === 'none' && seen(el) && has(el.getBoundingClientRect(), x, y)) found.push(el); });
    const area = (el) => { const r = el.getBoundingClientRect(); return r.width * r.height; };
    const el = found.sort((a, b) => area(a) - area(b))[0] || (window.designParts || []).find((o) => has(o.rect(), x, y));
    return el ? partOf(el) : null;
  }

  /* ── 기록 ── */
  const save = (p) => { p.from ||= { ...plain(p.rect()), font: p.font, vw: innerWidth, vh: innerHeight }; const old = { ...p.state }; undo.push(() => { p.state = old; p.apply(old); paint(p); }); copied = false; };
  const plain = (r) => ({ left: r.left + scrollX, top: r.top + scrollY, width: r.width, height: r.height });
  const set = (p, next) => { Object.assign(p.state, next); p.apply(p.state); };
  // 반대쪽 모서리가 제자리에 있도록 위치를 맞춘다
  const pin = (p, start, sx, sy) => {
    const r = p.rect();
    const ex = sx < 0 ? start.left + start.width - (r.left + r.width) : start.left - r.left;
    const ey = sy < 0 ? start.top + start.height - (r.top + r.height) : start.top - r.top;
    set(p, { dx: p.state.dx + ex, dy: p.state.dy + ey });
  };
  function report() {
    const n = Math.round, list = touched(), f = list[0]?.from || { vw: innerWidth, vh: innerHeight };
    const mode = (sig) => (tokens.size || list.some((p) => Object.keys(p.state.colors).length) ? `, ${sig.dark ? '어두운' : '밝은'} 화면` : '');
    return [`[디자인 수정] ${document.title || location.pathname.split('/').pop()} (화면 ${f.vw}×${f.vh}${mode(signature())}${location.hash ? `, ${location.hash}` : ''})`,
      ...list.map((p, i) => {
        const a = p.from, b = plain(p.rect()), s = p.state, out = [];
        const scene = p.kind === 'scene', x = n(scene ? s.dx : b.left - a.left), y = n(scene ? s.dy : b.top - a.top);
        if (changed(s) && (x || y)) out.push(`위치 ${[x && `${x > 0 ? '오른쪽' : '왼쪽'}으로 ${Math.abs(x)}`, y && `${y > 0 ? '아래' : '위'}로 ${Math.abs(y)}`].filter(Boolean).join(', ')}px${scene ? '' : ` (왼쪽 ${n(a.left)}→${n(b.left)}, 위 ${n(a.top)}→${n(b.top)})`}`);
        if (s.scale !== 1) out.push(`크기 ${n(s.scale * 100)}%`);
        else if (n(a.width) !== n(b.width) || n(a.height) !== n(b.height)) out.push(`크기 ${n(a.width)}×${n(a.height)}→${n(b.width)}×${n(b.height)}`);
        if (s.font !== null) out.push(`글자 ${n(a.font)}→${n(s.font)}px`);
        Object.values(s.colors).forEach((c, _, all) => out.push(`${c.label}색 ${c.from}→${c.to}${c.token ? ` (${c.token})` : ''}${new Set(all.map((x) => x.when)).size > 1 && c.when ? ` ["${c.when}"일 때]` : ''}`));
        if (s.memo) out.push(`메모: ${s.memo}`);
        return `${i + 1}. ${p.name} — ${out.join(' · ')}${a.vw !== f.vw ? ` (화면 폭 ${a.vw}에서)` : ''}`;
      }),
      ...[...tokens].map(([name, c], i) => `${list.length + i + 1}. 같은 색 모두 — ${name} ${c.from}→${c.to} (${c.by}에서 고름)`)].join('\n');
  }

  /* ── 색 ── */
  const pixel = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (css) => { pixel.clearRect(0, 0, 1, 1); pixel.fillStyle = '#000'; pixel.fillStyle = css; pixel.fillRect(0, 0, 1, 1); return [...pixel.getImageData(0, 0, 1, 1).data]; };
  const hex = (css) => `#${rgba(css).slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  const luma = (c) => { const [r, g, b] = rgba(c).map((v) => { const x = v / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const contrast = (a, b) => { const [x, y] = [luma(a), luma(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
  // 눈에 고르게 보이는 색상표를 만든다 (OKLCH → 화면 색, 표현할 수 없는 색은 채도를 낮춘다)
  const oklch = (L, C, H) => {
    for (let c = C; ; c -= .005) {
      const a = Math.max(c, 0) * Math.cos(H * Math.PI / 180), b = Math.max(c, 0) * Math.sin(H * Math.PI / 180);
      const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
      const rgb = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
      if (c <= 0 || rgb.every((v) => v >= -.0005 && v <= 1.0005)) return `#${rgb.map((v) => { const x = Math.min(1, Math.max(0, v)); return Math.round(255 * (x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055)).toString(16).padStart(2, '0'); }).join('')}`;
    }
  };
  const HUES = [['빨강', 25], ['주황', 50], ['황토', 72], ['노랑', 98], ['연두', 125], ['초록', 150], ['청록', 185], ['하늘', 225], ['파랑', 258], ['남보라', 285], ['보라', 315], ['분홍', 355]];
  const TONES = [['아주 연한', .94, .05], ['연한', .86, .1], ['밝은', .75, .15], ['선명한', .62, .2], ['진한', .47, .16], ['아주 진한', .33, .11]];
  const GRAYS = ['#ffffff', '#d9d9d9', '#ababab', '#767676', '#454545', '#111111'];

  // 시안의 스타일에서 색으로 쓰이는 CSS 변수를 모은다
  let tokenNames = null;
  const collect = () => {
    if (tokenNames) return tokenNames;
    const names = new Set(), walk = (rules) => { for (const r of rules) { if (r.style) for (const k of r.style) if (k.startsWith('--')) names.add(k); if (r.cssRules) walk(r.cssRules); } };
    for (const s of document.styleSheets) { try { walk(s.cssRules); } catch { /* 다른 사이트의 스타일은 읽을 수 없다 */ } }
    const cs = getComputedStyle(document.documentElement);
    tokenNames = [...names].filter((k) => { const v = cs.getPropertyValue(k).trim(); return v && CSS.supports('color', v) && !/^(inherit|initial|unset|revert|currentcolor|transparent)/i.test(v); });
    return tokenNames;
  };
  const rootStyle = document.documentElement.style;
  const tokenValue = (k) => hex(getComputedStyle(document.documentElement).getPropertyValue(k).trim());
  // 지금이 낮 화면인지 밤 화면인지: 바꾸기 전 색 전체로 구분한다. 낮에 고른 색이 밤 화면에 남지 않게 한다
  const rootInline = new Map();
  const bare = (fn) => { tokens.forEach((c, k) => rootStyle.setProperty(k, rootInline.get(k) || '')); const v = fn(); tokens.forEach((c, k) => { if (c.on) rootStyle.setProperty(k, c.to); }); return v; };
  const signature = () => bare(() => { const cs = getComputedStyle(document.documentElement), page = [document.body, document.documentElement].map((el) => getComputedStyle(el).backgroundColor).find((c) => rgba(c)[3] > 0) || '#fff'; return { key: collect().map((k) => cs.getPropertyValue(k).trim()).join() + page, dark: luma(page) < .18 }; });
  const applyTokens = (sig) => tokens.forEach((c, k) => { c.on = c.sig === sig; rootStyle.setProperty(k, c.on ? c.to : rootInline.get(k) || ''); });
  function syncColors() {
    const sig = signature().key;
    applyTokens(sig);
    parts.forEach((p) => paint(p, sig));
    dispatchEvent(new CustomEvent('designchange'));
  }
  const quiet = (nodes, fn) => { const old = nodes.map((n) => n.style.transition); nodes.forEach((n) => { n.style.transition = 'none'; }); const v = fn(); nodes.forEach((n, i) => { n.style.transition = old[i]; }); return v; };

  // 요소에서 바꿀 수 있는 색 자리: 바탕, 글자, 테두리, 그림
  function slotsOf(p) {
    if (p.kind === 'scene') return (p.target.colors?.() || []).map((c) => ({ key: c.token, label: c.label, token: c.token, scene: true }));
    if (p.slots) return p.slots;
    const el = p.target, cs = getComputedStyle(el), all = [el, ...el.querySelectorAll('*')], out = [];
    const group = (list, prop) => { const first = getComputedStyle(list[0])[prop]; return list.filter((n) => getComputedStyle(n)[prop] === first); };
    if (p.kind === 'box' && !el.matches('img,video,canvas,svg')) out.push({ key: 'bg', label: '바탕', prop: 'backgroundColor', nodes: [el] });
    const texts = all.filter((n) => n.matches('input,textarea') || [...n.childNodes].some((c) => c.nodeType === 3 && c.data.trim()));
    if (texts.length) out.push({ key: 'text', label: '글자', prop: 'color', nodes: group(texts, 'color') });
    if (parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth) > 0 && cs.borderStyle !== 'none') out.push({ key: 'line', label: '테두리', prop: 'borderColor', nodes: [el] });
    const shapes = all.filter((n) => n.matches('svg *') && n instanceof SVGGeometryElement);
    const fills = shapes.filter((n) => getComputedStyle(n).fill !== 'none'), strokes = shapes.filter((n) => getComputedStyle(n).stroke !== 'none');
    if (fills.length) out.push({ key: 'fill', label: '그림', prop: 'fill', nodes: group(fills, 'fill') });
    if (strokes.length) out.push({ key: 'stroke', label: '그림 선', prop: 'stroke', nodes: group(strokes, 'stroke') });
    p.slots = out;
    return out;
  }
  const readProp = (slot) => { const cs = getComputedStyle(slot.nodes[0]); return slot.prop === 'borderColor' ? cs.borderTopColor : cs[slot.prop]; };
  // 덧씌운 색을 걷어 낸 원래 색
  const baseOf = (slot) => quiet(slot.nodes, () => { sheet.disabled = true; const v = readProp(slot), out = rgba(v)[3] ? hex(v) : ''; sheet.disabled = false; readProp(slot); return out; });
  const editOf = (p, slot) => Object.values(p.state.colors).find((c) => c.slot === slot.key && c.on);
  const without = (p, c) => Object.fromEntries(Object.entries(p.state.colors).filter(([, v]) => v !== c));
  const nowColor = (p, slot) => (slot.scene ? tokenValue(slot.token) : editOf(p, slot)?.to ?? baseOf(slot));
  // 이 색이 어느 CSS 변수에서 왔는지: 변수를 잠깐 바꿔 보고 색이 따라 바뀌는지 본다
  const tokenOf = (p, slot) => {
    if (slot.scene) return slot.token;
    const own = editOf(p, slot);
    if (own) return own.home;
    return quiet(slot.nodes, () => {
      const before = readProp(slot);
      return collect().find((k) => { const old = rootStyle.getPropertyValue(k); rootStyle.setProperty(k, 'rgb(1 2 3)'); const hit = readProp(slot) !== before; rootStyle.setProperty(k, old); return hit; }) || null;
    });
  };
  // 색은 요소를 직접 고치지 않고 스타일 한 장을 덧씌운다. 지우면 원래 모습이 그대로 남는다
  const sheet = document.createElement('style');
  document.head.append(sheet);
  const CSS_NAME = { backgroundColor: 'background-color', color: 'color', borderColor: 'border-color', fill: 'fill', stroke: 'stroke' };
  let ids = 0;
  // 고른 색은 고를 때와 같은 모습일 때만 입힌다. 버튼이 '물 줬어요'처럼 다른 모습으로 바뀌면 물러난다
  function paint(p, sig = signature().key) {
    if (p.kind === 'scene') return;
    Object.values(p.state.colors).forEach((c) => { c.on = c.sig === sig && baseOf(p.slots.find((s) => s.key === c.slot)) === c.base; });
    sheet.textContent = [...parts.values()].filter((q) => q.slots).flatMap((q) => q.slots.flatMap((s) => {
      const c = editOf(q, s);
      return c ? s.nodes.map((n) => {
        n.dataset.designId ||= ++ids;
        return `[data-design-id="${n.dataset.designId}"]{${CSS_NAME[s.prop]}:${c.to}!important${s.key === 'bg' ? ';background-image:none!important' : ''}}`;
      }) : [];
    })).join('\n');
  }
  // 변수의 색이 바뀌면 그 위에 고른 색의 기준도 함께 옮긴다
  const rebase = (change) => {
    const live = [...parts.values()].flatMap((p) => (p.slots || []).map((s) => [editOf(p, s), s])).filter(([c]) => c);
    change();
    live.forEach(([c, s]) => { c.base = baseOf(s); });
  };
  let slotKey = null, scopeAll = false, live = false, noDrop = !('EyeDropper' in window);
  const slotNow = () => { const list = sel ? slotsOf(sel) : []; return list.find((s) => s.key === slotKey) || list[0]; };
  function setColor(value, token) {
    const p = sel, slot = slotNow(), to = hex(value), home = tokenOf(p, slot), sig = signature().key;
    if (scopeAll && home || slot.scene) {
      if (!live) { const old = new Map([...tokens].map(([k, c]) => [k, { ...c }])), s = p.state; undo.push(() => { rebase(() => { tokens.forEach((c, k) => rootStyle.setProperty(k, rootInline.get(k) || '')); tokens.clear(); old.forEach((c, k) => tokens.set(k, c)); applyTokens(signature().key); }); p.state = s; syncColors(); }); }
      if (!rootInline.has(home)) rootInline.set(home, rootStyle.getPropertyValue(home));
      const own = !slot.scene && editOf(p, slot);
      if (own) p.state = { ...p.state, colors: without(p, own) };
      const prev = tokens.get(home), from = prev?.sig === sig ? prev.from : bare(() => tokenValue(home));
      rebase(() => {
        if (to === from) { tokens.delete(home); rootStyle.setProperty(home, rootInline.get(home) || ''); } else tokens.set(home, { from, to, sig, on: true, by: slot.scene ? p.name : `${p.name}의 ${slot.label}` });
        applyTokens(sig);
      });
      syncColors();
    } else {
      const prev = editOf(p, slot), base = prev ? prev.base : baseOf(slot), from = prev?.from || base || '없음';
      if (!live) save(p);
      const rest = prev ? without(p, prev) : p.state.colors, when = (p.target.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 20);
      p.state = { ...p.state, colors: to === from ? rest : { ...rest, [`${slot.key}#${++ids}`]: { slot: slot.key, label: slot.label, from, to, token, home, sig, base, when, on: true } } };
      paint(p, sig);
    }
    copied = false; drawColor(); bar();
  }
  // 글자 뒤의 실제 바탕색. 그림이나 3D 위라면 알 수 없다
  function behind(el) {
    const r = el.getBoundingClientRect(), over = [...document.querySelectorAll('canvas,img,video')].some((c) => { const q = c.getBoundingClientRect(); return q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top; });
    for (let n = el; n; n = n.parentElement) { const cs = getComputedStyle(n), c = rgba(cs.backgroundColor); if (cs.backgroundImage !== 'none') return null; if (c[3] > 242) return over && (n === document.body || n === document.documentElement) ? null : hex(cs.backgroundColor); if (c[3] > 0) return null; }
    return over ? null : '#ffffff';
  }
  function drawColor() {
    const slot = slotNow(), now = nowColor(sel, slot), home = tokenOf(sel, slot);
    $('.slots').replaceChildren(...slotsOf(sel).map((s) => { const b = document.createElement('button'); b.className = 'sub'; b.dataset.slot = s.key; b.textContent = s.label; b.setAttribute('aria-pressed', String(s === slot)); return b; }));
    const cell = (color, label, token) => { const b = document.createElement('button'); b.style.background = color; b.dataset.color = color; if (token) b.dataset.token = token; b.title = b.ariaLabel = label; if (color === now) b.className = 'now'; return b; };
    const seenColor = new Set();
    $('.swatches').replaceChildren(...collect().map((k) => [k, tokenValue(k)]).filter(([, c]) => !seenColor.has(c) && seenColor.add(c)).map(([k, c]) => cell(c, `${k} ${c}`, k)));
    $('.swatches').hidden = $('.color small').hidden = !seenColor.size;
    if (!$('.chart').childElementCount) TONES.forEach(([tone, L, C], i) => $('.chart').append(cell(GRAYS[i], ['흰색', '연한 회색', '밝은 회색', '회색', '진한 회색', '검정'][i]), ...HUES.map(([name, H]) => cell(oklch(L, C, H), `${tone} ${name}`))));
    root.querySelectorAll('.chart button').forEach((b) => b.classList.toggle('now', b.dataset.color === now));
    $('input[type=color]').value = now || '#ffffff';
    if (root.activeElement !== $('input[type=text]')) $('input[type=text]').value = now || '';
    act('drop').hidden = noDrop;
    $('.scope').hidden = slot.scene || !home; act('here').setAttribute('aria-pressed', String(!scopeAll)); act('all').setAttribute('aria-pressed', String(scopeAll));
    const read = $('.read'), txt = sel.kind === 'scene' ? null : slotsOf(sel).find((s) => s.key === 'text');
    read.className = 'read'; read.textContent = ''; act('fix').hidden = true;
    if (txt) {
      const n = txt.nodes[0], cs = getComputedStyle(n), back = behind(n);
      if (!back) read.textContent = '그림 위의 글자예요. 잘 읽히는지 눈으로 확인하세요.';
      else { const size = parseFloat(cs.fontSize), need = size >= 24 || (size >= 18.66 && +cs.fontWeight >= 700) ? 3 : 4.5, ratio = contrast(nowColor(sel, txt), back), ok = ratio >= need; read.classList.toggle('bad', !ok); act('fix').hidden = ok; read.textContent = ok ? `글자가 잘 읽혀요 (대비 ${ratio.toFixed(1)})` : `글자가 읽기 어려워요 (대비 ${ratio.toFixed(1)}, ${need} 이상이 좋아요)`; }
    }
  }
  const openColor = (open) => { $('.color').hidden = !open; dock.classList.toggle('painting', open); edge.hidden = open; if (open) { memo.hidden = true; drawColor(); } draw(); };

  /* ── 그리기 ── */
  const put = (box, r) => Object.assign(box.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  function select(p) {
    if (p !== sel) { slotKey = null; scopeAll = false; $('.color').hidden = true; dock.classList.remove('painting'); edge.hidden = false; }
    sel = p; hover.hidden = true; memo.hidden = true;
    frame.hidden = dock.hidden = !p;
    bar();
    if (!p) return;
    frame.querySelectorAll('.h').forEach((h) => { const corner = h.dataset.d.length === 2; h.hidden = !(corner || p.kind === 'box' || (p.kind === 'text' && 'ew'.includes(h.dataset.d))); });
    act('font-').hidden = act('font+').hidden = p.kind === 'scene';
    act('parent').hidden = !(p.target instanceof Element && p.target.parentElement?.closest('[data-part]'));
    act('color').hidden = !slotsOf(p).length;
    memo.value = p.state.memo;
    if (!$('.color').hidden) drawColor();
    draw();
  }
  function draw() {
    if (!sel) return;
    const r = sel.rect();
    put(frame, r);
    const painting = !$('.color').hidden, side = painting && innerWidth >= 760;
    dock.className = `dock ${painting ? 'painting ' : ''}${side ? (r.left + r.width / 2 > innerWidth / 2 ? 'left' : 'right') : r.top + r.height / 2 > innerHeight / 2 ? 'top' : 'bottom'}`;
    $('.dock b').textContent = sel.name;
    $('.size').textContent = sel.kind === 'scene' ? `${Math.round(sel.state.scale * 100)}%` : `${Math.round(r.width)}×${Math.round(r.height)}`;
    $('.warn').hidden = !(sel.press && (r.width < TOUCH - .5 || r.height < TOUCH - .5));
  }
  function bar() {
    const n = touched().length + tokens.size;
    act('copy').hidden = !n; act('copy').textContent = `${n}곳 복사`;
    act('undo').hidden = !undo.length;
    $('.hint').hidden = !on || !!sel || n > 0;
    act('toggle').textContent = on ? '수정 끝' : '수정'; act('toggle').setAttribute('aria-pressed', String(on));
  }
  const tick = () => { if (on) { draw(); requestAnimationFrame(tick); } };

  /* ── 끌기 ── */
  const guides = (p) => {
    const X = [innerWidth / 2], Y = [innerHeight / 2];
    document.querySelectorAll('[data-part]').forEach((el) => {
      if (el === p.target || (p.target instanceof Element && (el.contains(p.target) || p.target.contains(el))) || !seen(el)) return;
      const r = el.getBoundingClientRect();
      X.push(r.left, r.left + r.width / 2, r.right); Y.push(r.top, r.top + r.height / 2, r.bottom);
    });
    return { X, Y };
  };
  const snap = (edges, lines) => {
    let best = null;
    edges.forEach((e) => lines.forEach((l) => { const d = l - e; if (Math.abs(d) <= SNAP && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, l }; }));
    return best;
  };
  const showLine = (axis, hit) => { const l = $(`.line.${axis}`); l.hidden = !hit; if (hit) l.style[axis === 'x' ? 'left' : 'top'] = `${hit.l}px`; };

  frame.addEventListener('pointerdown', (e) => {
    if (!e.target.dataset.d) return;
    e.preventDefault(); e.stopPropagation();
    begin(e, sel, e.target.dataset.d);
  });
  glass.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const inside = sel && has(sel.rect(), e.clientX, e.clientY), p = inside ? sel : pick(e.clientX, e.clientY);
    // 손가락: 먼저 눌러서 고른 것만 끌린다. 그 밖에서 끌면 화면이 스크롤된다
    if (e.pointerType === 'touch' && !inside) drag = { id: e.pointerId, scroll: true, p, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY };
    else if (p) { if (!inside) select(p); begin(e, p, '', inside); } else select(null);
    if (drag) glass.setPointerCapture(e.pointerId);
  });
  function begin(e, p, dir, inside) {
    drag = { id: e.pointerId, p, dir, inside, x: e.clientX, y: e.clientY, r: plainView(p.rect()), s: { ...p.state }, lines: guides(p) };
    if (dir) glass.setPointerCapture(e.pointerId);
  }
  const plainView = (r) => ({ left: r.left, top: r.top, width: r.width, height: r.height });

  glass.addEventListener('pointermove', (e) => {
    if (!drag) { if (e.pointerType === 'mouse') { const p = pick(e.clientX, e.clientY); hover.hidden = !p || p === sel; if (p && p !== sel) put(hover, p.rect()); glass.style.cursor = p ? 'move' : 'default'; } return; }
    if (e.pointerId !== drag.id) return;
    const mx = e.clientX - drag.x, my = e.clientY - drag.y;
    if (!drag.moved) { if (Math.hypot(mx, my) < (e.pointerType === 'touch' ? 6 : 3)) return; drag.moved = true; if (!drag.scroll) { save(drag.p); hover.hidden = true; dock.style.visibility = edge.style.visibility = 'hidden'; } }
    if (drag.scroll) { scrollBy(drag.lx - e.clientX, drag.ly - e.clientY); drag.lx = e.clientX; drag.ly = e.clientY; return; }
    const { p, r, s, dir, lines } = drag;
    if (!dir) {
      let nx = Math.min(innerWidth - MIN, Math.max(MIN - r.width, r.left + mx)), ny = Math.min(innerHeight - MIN, Math.max(MIN - r.height, r.top + my));
      const sx = e.altKey ? null : snap([nx, nx + r.width / 2, nx + r.width], lines.X), sy = e.altKey ? null : snap([ny, ny + r.height / 2, ny + r.height], lines.Y);
      nx += sx ? sx.d : 0; ny += sy ? sy.d : 0; showLine('x', sx); showLine('y', sy);
      set(p, { dx: s.dx + nx - r.left, dy: s.dy + ny - r.top });
      return;
    }
    const sx = dir.includes('e') ? 1 : dir.includes('w') ? -1 : 0, sy = dir.includes('s') ? 1 : dir.includes('n') ? -1 : 0;
    const w = Math.max(MIN, r.width + sx * mx), h = Math.max(MIN, r.height + sy * my);
    const k = Math.abs(w / r.width - 1) > Math.abs(h / r.height - 1) ? w / r.width : h / r.height; // 더 많이 끈 쪽을 따른다
    if (p.kind === 'scene') set(p, { scale: Math.min(4, Math.max(.2, s.scale * k)) });
    else if (p.kind === 'text' && sx && sy) { set(p, { dx: s.dx, dy: s.dy, font: Math.min(400, Math.max(10, (s.font ?? p.font) * k)), w: s.w === null ? null : s.w * k }); pin(p, r, sx, sy); }
    else { set(p, { dx: s.dx, dy: s.dy, w: sx ? w : s.w, h: sy ? h : s.h }); pin(p, r, sx, sy); }
  });
  const drop = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    dock.style.visibility = edge.style.visibility = ''; showLine('x', null); showLine('y', null);
    if (!d.moved && !d.dir && (d.scroll || d.inside)) select(d.scroll ? d.p : pick(e.clientX, e.clientY)); // 끌지 않고 누르면 그 자리의 요소를 고른다
    bar();
  };
  ['pointerup', 'pointercancel'].forEach((t) => glass.addEventListener(t, drop));

  /* ── 버튼과 키보드 ── */
  const step = (d) => { const p = sel, r = plainView(p.rect()); save(p); set(p, { font: Math.max(10, Math.round((p.state.font ?? p.font) + d)) }); if (p.kind === 'text') pin(p, r, 1, 1); bar(); };
  const back = () => { const last = undo.pop(); if (!last) return; last(); copied = false; if (sel) select(sel); bar(); };
  const actions = {
    toggle() { on = !on; glass.hidden = !on; if (!on) select(null); else requestAnimationFrame(tick); hover.hidden = true; bar(); },
    undo: back, undo2: back,
    // 바탕에 맞춰 흰색과 검정 중 더 잘 읽히는 쪽으로
    fix() { const txt = slotsOf(sel).find((s) => s.key === 'text'), back = behind(txt.nodes[0]), keep = [slotKey, scopeAll]; slotKey = 'text'; scopeAll = false; setColor(contrast('#ffffff', back) >= contrast('#111111', back) ? '#ffffff' : '#111111'); [slotKey, scopeAll] = keep; drawColor(); },
    'font-': () => step(-1), 'font+': () => step(1),
    parent: () => select(partOf(sel.target.parentElement.closest('[data-part]'))),
    memo() { memo.hidden = !memo.hidden; if (!memo.hidden) memo.focus(); },
    reset() { save(sel); sel.state = fresh(); sel.apply(sel.state); paint(sel); select(sel); bar(); },
    color: () => openColor(true), done: () => openColor(false),
    here() { scopeAll = false; drawColor(); }, all() { scopeAll = true; drawColor(); },
    uncolor() {
      const slot = slotNow(), home = tokenOf(sel, slot);
      const own = !slot.scene && editOf(sel, slot);
      if (own) { save(sel); sel.state = { ...sel.state, colors: without(sel, own) }; paint(sel); drawColor(); bar(); }
      else if (tokens.has(home)) { const keep = scopeAll; scopeAll = true; setColor(tokens.get(home).from); scopeAll = keep; drawColor(); }
    },
    async drop() { try { setColor((await new EyeDropper().open()).sRGBHex); } catch (err) { if (err.name !== 'AbortError') { noDrop = true; drawColor(); } } }, // 막힌 곳에서는 버튼을 숨긴다
    selectall() { const a = $('.copybox textarea'); a.focus(); a.select(); }, closebox() { box2.hidden = true; },
    async copy() {
      const text = report();
      const area = $('.copybox textarea');
      area.value = text;
      let ok = false;
      try { await navigator.clipboard.writeText(text); ok = true; } catch {
        // 미리보기 창처럼 복사가 막힌 곳: 예전 방식으로 한 번 더 해 보고, 그래도 안 되면 내용을 보여준다
        box2.hidden = false; area.focus(); area.select();
        try { ok = document.execCommand('copy'); } catch { ok = false; }
        box2.hidden = ok;
      }
      copied = true;
      if (ok) { act('copy').textContent = '복사했어요'; setTimeout(bar, 1500); }
    },
  };
  root.addEventListener('click', (e) => { const d = e.target.dataset || {}; if (d.a) actions[d.a](); else if (d.slot) { slotKey = d.slot; drawColor(); } else if (d.color) setColor(d.color, d.token); });
  $('input[type=color]').addEventListener('input', (e) => { setColor(e.target.value); live = true; });
  $('input[type=color]').addEventListener('change', () => { live = false; });
  $('input[type=text]').addEventListener('input', (e) => { const v = e.target.value.trim().replace(/^#?/, '#'); if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) setColor(v); });
  // 낮·밤 전환을 따라간다
  new MutationObserver((list) => { if (list.some((m) => m.attributeName !== 'style') && (tokens.size || touched().length)) { syncColors(); if (sel && !$('.color').hidden) drawColor(); } }).observe(document.documentElement, { attributes: true });
  // 버튼이 눌림·완료처럼 모습을 바꾸면 고른 색을 다시 맞춘다
  new MutationObserver((list) => {
    const real = list.filter((m) => /^(class|disabled|hidden|aria-|data-(?!design))/.test(m.attributeName));
    if (!real.length || !(tokens.size || [...parts.values()].some((p) => Object.keys(p.state.colors).length))) return;
    if (real.some((m) => m.target === document.body)) syncColors(); else { const sig = signature().key; parts.forEach((p) => { if (Object.keys(p.state.colors).length) paint(p, sig); }); }
    if (sel && !$('.color').hidden) drawColor();
  }).observe(document.body, { attributes: true, subtree: true });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncColors);
  memo.addEventListener('focus', () => { memo.dataset.old = sel.state.memo; });
  memo.addEventListener('input', () => { if (memo.value.trim() !== sel.state.memo) { if (sel.state.memo === memo.dataset.old) save(sel); sel.state.memo = memo.value.trim(); bar(); } });
  addEventListener('keydown', (e) => {
    if (!on) return;
    const typing = e.composedPath()[0].matches?.('textarea,input');
    if (e.key === 'Escape') { if (!box2.hidden) box2.hidden = true; else if (typing) memo.hidden = true; else if (!$('.color').hidden) openColor(false); else select(null); } else if (typing) return;
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') back();
    else if (sel && e.key.startsWith('Arrow')) { const n = e.shiftKey ? 10 : 1, s = sel.state; save(sel); set(sel, { dx: s.dx + ({ ArrowRight: n, ArrowLeft: -n }[e.key] || 0), dy: s.dy + ({ ArrowDown: n, ArrowUp: -n }[e.key] || 0) }); bar(); } else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  addEventListener('beforeunload', (e) => { if (!copied && touched().length + tokens.size) e.preventDefault(); });
})();
