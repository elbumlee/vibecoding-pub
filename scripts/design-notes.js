/*
 * design-notes.js — 화면을 직접 눌러 수정 메모를 남기는 도구 (/디자인 시안 전용)
 *
 * 쓰는 법: 시안 HTML의 </body> 바로 앞에 이 파일 내용을 <script>로 넣는다. 앱 코드에는 넣지 않는다.
 *   1) 오른쪽 가장자리 "메모" 버튼을 켠다  2) 바꾸고 싶은 곳을 누르고 적는다  3) "복사"해서 채팅에 붙여넣는다
 * data-part="저장 버튼" 처럼 이름을 붙여 둔 요소는 그 이름으로, 없으면 보이는 글자로 기록된다.
 */
(() => {
  if (window.__designNotes) return;
  window.__designNotes = true;

  const notes = [];
  let on = false;
  let target = null;

  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      * { box-sizing: border-box; font: 500 14px/1.45 system-ui, sans-serif; }
      [hidden] { display: none !important; }
      button { min-height: 44px; padding: 0 16px; border: 0; border-radius: 10px; background: #1b1b1b; color: #fff; cursor: pointer; }
      button.sub { background: #e9e9e9; color: #1b1b1b; }
      button:focus-visible, textarea:focus-visible { outline: 3px solid #2f7bff; outline-offset: 2px; }
      /* 앱의 상단바·하단 메뉴를 가리지 않도록 오른쪽 가장자리 가운데에 둔다 */
      .bar { position: fixed; right: 0; top: 50%; transform: translateY(-50%); display: flex; flex-direction: column; align-items: flex-end; gap: 8px; pointer-events: auto; }
      .bar button { border-radius: 10px 0 0 10px; box-shadow: 0 0 0 1px rgba(255,255,255,.45), 0 2px 10px rgba(0,0,0,.25); }
      .box { position: fixed; border: 2px solid #2f7bff; border-radius: 6px; background: rgba(47,123,255,.12); }
      .form { position: fixed; width: min(300px, calc(100vw - 24px)); padding: 12px; border-radius: 14px; background: #fff; color: #1b1b1b;
              box-shadow: 0 12px 40px rgba(0,0,0,.28); pointer-events: auto; }
      .form b { display: block; margin-bottom: 8px; font-weight: 700; }
      textarea { width: 100%; height: 84px; padding: 10px; border: 1px solid #bbb; border-radius: 10px; font-size: 16px; resize: vertical; }
      .row { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
    </style>
    <div class="box" hidden></div>
    <div class="form" role="dialog" aria-label="수정 메모" hidden>
      <b></b><textarea placeholder="예: 더 크게, 색을 차분하게"></textarea>
      <div class="row"><button class="sub" data-a="cancel">취소</button><button data-a="save">남기기</button></div>
    </div>
    <div class="bar"><button class="sub" data-a="copy" hidden></button><button data-a="toggle" aria-pressed="false">메모</button></div>`;
  document.body.append(host);

  const $ = (s) => root.querySelector(s);
  const box = $('.box'), form = $('.form'), text = $('textarea');
  const copyBtn = $('[data-a=copy]'), toggleBtn = $('[data-a=toggle]');

  const nameOf = (el) => {
    const part = el.closest('[data-part]');
    if (part) return part.dataset.part;
    const label = (el.getAttribute('aria-label') || el.alt || el.innerText || '').trim().replace(/\s+/g, ' ');
    return label ? `"${label.slice(0, 30)}"` : `이름 없는 ${el.tagName.toLowerCase()}`;
  };
  const place = (el) => {
    const r = el.getBoundingClientRect();
    Object.assign(box.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    box.hidden = false;
  };
  const close = () => { form.hidden = true; box.hidden = true; target = null; };
  const refresh = () => {
    copyBtn.hidden = notes.length === 0;
    copyBtn.textContent = `메모 ${notes.length}개 복사`;
  };
  const toText = () => [
    `[디자인 수정 메모] ${document.title || location.pathname.split('/').pop()}`,
    ...notes.map((n, i) => `${i + 1}. ${n.name} (${n.where}, 화면 폭 ${n.width}px): ${n.memo}`),
  ].join('\n');

  const pick = (e) => (on && form.hidden && !e.composedPath().includes(host)
    ? (e.target.closest('[data-part]') || e.target) : null);

  document.addEventListener('pointermove', (e) => { const el = pick(e); if (el) place(el); }, true);
  // 메모 중에는 시안의 버튼이 실제로 눌리지 않게 막는다
  ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach((type) => document.addEventListener(type, (e) => {
    if (on && !e.composedPath().includes(host)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true));
  document.addEventListener('click', (e) => {
    if (!on || e.composedPath().includes(host)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const el = pick(e);
    if (!el) return;
    target = { name: nameOf(el), where: location.hash || '첫 화면', width: innerWidth };
    place(el);
    $('.form b').textContent = target.name;
    text.value = '';
    form.hidden = false;
    const w = form.offsetWidth, h = form.offsetHeight;
    form.style.left = `${Math.max(12, Math.min(e.clientX, innerWidth - w - 12))}px`;
    form.style.top = `${Math.max(12, Math.min(e.clientY + 12, innerHeight - h - 12))}px`;
    text.focus();
  }, true);

  root.addEventListener('click', async (e) => {
    const action = e.target.dataset && e.target.dataset.a;
    if (action === 'toggle') {
      on = !on;
      toggleBtn.textContent = on ? '메모 끝' : '메모';
      toggleBtn.setAttribute('aria-pressed', String(on));
      close();
    } else if (action === 'cancel') {
      close();
    } else if (action === 'save') {
      const memo = text.value.trim();
      if (memo) notes.push({ ...target, memo });
      close();
      refresh();
    } else if (action === 'copy') {
      try {
        await navigator.clipboard.writeText(toText());
        copyBtn.textContent = '복사했어요';
        setTimeout(refresh, 1500);
      } catch {
        window.prompt('아래 내용을 복사해 채팅에 붙여넣으세요', toText());
      }
    }
  });
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
})();
