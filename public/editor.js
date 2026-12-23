'use strict';
// 直接在排版好的文件上編輯。
// 原則：每個最上層區塊都記得自己的原始碼；沒動過的區塊存檔時原樣寫回，只有改過的才重新轉成 Markdown。
const Visual = (() => {
  const SIMPLE = /^<\/?(br|kbd|sub|sup|u|ins|mark|b|i|strong|em|del|s|code)\s*\/?>$/i;
  const PUNCT = /[\p{P}\p{S}]/u, WORD = /[^\s\p{P}\p{S}]/u;
  let art, hooks, doc = null, hist = [], pos = 0, timer, composing = false, bullet = '-';
  const swap = new Map(); // 換掉的節點 → 新節點，給 keep() 找回游標

  const mk = (tag, ...kids) => { const e = document.createElement(tag); e.append(...kids); return e; };
  const isList = e => e?.tagName === 'UL' || e?.tagName === 'OL';
  const blank = e => !e.textContent.trim() && !e.querySelector('img,input,.math,.noimg,hr,table');
  const fill = e => { if (!e.childNodes.length || (blank(e) && !e.querySelector('br'))) { for (const n of e.childNodes) swap.set(n, e); e.replaceChildren(mk('br')); } return e; };

  // ───────── HTML → Markdown ─────────
  const td = new TurndownService({headingStyle: 'atx', hr: '---', emDelimiter: '*'});
  td.escape = s => {
    s = s.replace(/\\(?=[!-\/:-@[-`{-~])/g, '\\\\').replace(/[*`]/g, '\\$&').replace(/~~/g, '\\~~')
      .replace(/(^|[^\p{L}\p{N}])_|_(?=$|[^\p{L}\p{N}])/gu, m => m.replace('_', '\\_'))
      .replace(/\[(?=[^\[\]]*\]\s?[(\[])/g, '\\[').replace(/<(?=[a-z\/!?])/gi, '\\<').replace(/&(?=#?\w+;)/g, '&amp;')
      .replace(/(^|\uE000)(\s*)(#{1,6}(?=\s|$)|[-+](?=\s|$)|>|=+(?=\s*$)|-{3,}|~{3,})/g, '$1$2\\$3').replace(/(^|\uE000)(\s*\d+)([.)])(?=\s|$)/g, '$1$2\\$3');
    return s.split('$').length > 2 ? s.replace(/\$/g, '\\$') : s;
  };
  // 粗體邊界是標點又緊貼文字時（**注意：**內容），Markdown 會認不出來，改用 HTML 標籤
  const wrap = (mark, tag) => (c, n) => {
    if (!c.trim()) return c;
    const p = n.previousSibling?.textContent.slice(-1) || '', x = n.nextSibling?.textContent[0] || '', t = n.textContent.trim();
    return (PUNCT.test(t[0]) && WORD.test(p)) || (PUNCT.test(t.slice(-1)) && WORD.test(x)) ? `<${tag}>${c}</${tag}>` : mark + c + mark;
  };
  const link = h => {
    let u = h; try { const d = decodeURI(h); if (encodeURI(d).replace(/%25/g, '%') === h) u = d; } catch {}
    return /[\s()<>]/.test(u) ? '<' + u.replace(/[<>]/g, encodeURIComponent) + '>' : u;
  };
  const title = n => n.title ? ' "' + n.title.replace(/"/g, '\\"') + '"' : '';
  td.addRule('strong', {filter: ['strong', 'b'], replacement: wrap('**', 'strong')});
  td.addRule('em', {filter: ['em', 'i'], replacement: wrap('*', 'em')});
  td.addRule('del', {filter: ['del', 's', 'strike'], replacement: wrap('~~', 'del')});
  td.addRule('a', {filter: n => n.nodeName === 'A' && n.getAttribute('href') != null, replacement: (c, n) => {
    const h = n.getAttribute('href'), t = n.textContent;
    if (!c.trim()) return '';
    if (/^https?:/.test(h) && (t === h || link(h) === t)) return /^\S/.test(n.nextSibling?.textContent || '') ? '<' + h + '>' : t;
    return `[${c}](${link(h)}${title(n)})`;
  }});
  td.addRule('img', {filter: 'img', replacement: (c, n) => `![${n.alt.replace(/[\[\]]/g, '\\$&')}](${link(n.dataset.src || n.getAttribute('src') || '')}${title(n)})`});
  td.addRule('noimg', {filter: n => n.nodeName === 'SPAN' && n.classList.contains('noimg'), replacement: (c, n) => `![${n.dataset.alt || ''}](${link(n.dataset.src || '')})`});
  td.addRule('math', {filter: n => n.classList?.contains('math'), replacement: (c, n) => n.nodeName === 'DIV' ? '\n\n' + n.dataset.raw.trim() + '\n\n' : n.dataset.raw});
  td.addRule('pre', {filter: 'pre', replacement: (c, n) => {
    const code = n.querySelector('code') || n, lang = /language-(\S+)/.exec(code.className)?.[1] || '';
    for (const b of n.querySelectorAll('br')) b.replaceWith('\n');
    const t = code.textContent.replace(/\uE000/g, '\n').replace(/\n+$/, ''), f = '`'.repeat(Math.max(3, ...[...t.matchAll(/^\s*(`{3,})/gm)].map(m => m[1].length + 1)));
    return `\n\n${f}${lang}\n${t}\n${f}\n\n`;
  }});
  td.addRule('check', {filter: n => n.nodeName === 'INPUT', replacement: (c, n) => n.hasAttribute('checked') ? '[x] ' : '[ ] '});
  td.addRule('li', {filter: 'li', replacement: (c, n, o) => {
    const p = n.parentNode, i = [...p.children].indexOf(n), m = p.nodeName === 'OL' ? (+p.getAttribute('start') || (p.hasAttribute('start') ? 0 : 1)) + i + '. ' : bullet + ' ';
    c = c.replace(/\uE000/g, '\n').trim().replace(/^\[([ x])\]\s+/, '[$1] ').replace(/\n/g, '\n' + ' '.repeat(m.length)).replace(/\n +(?=\n)/g, '\n');
    return m + c + (n.nextElementSibling ? [...n.children].some(x => x.nodeName === 'P') ? '\n\n' : '\n' : '');
  }});
  td.addRule('quote', {filter: 'blockquote', replacement: c => '\n\n' + c.replace(/\uE000/g, '\n').trim().replace(/^/gm, '> ').replace(/^> $/gm, '>') + '\n\n'});
  td.addRule('table', {filter: 'table', replacement: (c, n) => {
    const cell = x => { const w = x.cloneNode(true); for (const b of w.querySelectorAll('br')) b.replaceWith('\uE001'); return td.turndown(w).replace(/[\n\uE000]+/g, ' ').replace(/(\uE001\s*)+$/, '').replace(/\uE001/g, '<br>').replace(/\|/g, '\\|').trim(); };
    const rows = [...n.rows].map(r => [...r.cells].map(cell)), line = r => '| ' + r.join(' | ') + ' |';
    if (!rows.length) return '';
    const al = [...n.rows[0].cells].map(x => ({left: ':---', center: ':---:', right: '---:'})[x.getAttribute('align')] || '---');
    return '\n\n' + [line(rows[0]), line(al), ...rows.slice(1).map(line)].join('\n') + '\n\n';
  }});
  td.keep(['kbd', 'sub', 'sup', 'u', 'ins', 'mark']);

  function toMd(el, raw) {
    bullet = /^\s*([-*+])\s/.exec(raw || '')?.[1] || '-';
    const w = mk('div', el.cloneNode(true)), t = document.createTreeWalker(w, NodeFilter.SHOW_TEXT);
    while (t.nextNode()) if (!t.currentNode.parentElement.closest('.math')) t.currentNode.data = t.currentNode.data.replace(/[\u200B\uFEFF]/g, '').replace(/(\S)[ \t]*\n[ \t]*(?=\S)/g, '$1\uE000').replace(/\u00A0/g, ' ');
    return td.turndown(w).replace(/\uE000/g, '\n').trim();
  }

  // ───────── Markdown → 可編輯的區塊 ─────────
  // <details> 這類跨好幾段的 HTML 併成一塊，不讓人直接改，避免弄壞
  function groups(tokens) {
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
      const g = [tokens[i]];
      if (tokens[i].type === 'html') {
        const depth = () => { const s = g.filter(t => t.type === 'html').map(t => t.raw).join('').replace(/<!--[\s\S]*?-->/g, ''); return (s.match(/<(?!(?:br|hr|img|input|meta|link|source|wbr|col)\b)[a-z][^>]*(?<!\/)>/gi) || []).length - (s.match(/<\/[a-z]/gi) || []).length; };
        let j = i; while (depth() > 0 && j + 1 < tokens.length) g.push(tokens[++j]);
        if (depth() > 0) g.length = 1; else i = j;
      }
      out.push(g);
    }
    return out;
  }
  function load(text) {
    const crlf = /\r\n/.test(text), t = text.replace(/\r\n?/g, '\n'), fm = /^---\n(?:[\s\S]*?\n)?---[ \t]*(?:\n|$)/.exec(t)?.[0] || '';
    const tokens = marked.lexer(t.slice(fm.length));
    if (tokens.map(k => k.raw).join('') !== t.slice(fm.length)) return false;
    const d = {text, crlf, pre: fm, segs: [], end: /\n*$/.exec(t)[0]};
    art.replaceChildren();
    for (const g of groups(tokens)) {
      const raw = g.map(k => k.raw).join(''), frag = hooks.clean(marked.parser(g));
      let lock = g[0].type === 'html';
      marked.walkTokens(g, k => { if (k.type === 'html' && !SIMPLE.test(k.raw.trim())) lock = true; });
      if (!frag.textContent.trim() && !frag.children.length) { const last = d.segs.at(-1); if (last) last.gap += raw; else d.pre += raw; continue; }
      let e = frag.firstElementChild;
      if (lock || frag.children.length !== 1 || [...frag.childNodes].some(n => n !== e && n.textContent.trim())) { e = mk('div', frag); e.className = 'island'; e.contentEditable = 'false'; e.title = 'HTML 內容，要改請切到原始碼'; }
      e.dataset.g = d.segs.length; d.segs.push({raw, gap: '', tag: e.tagName}); art.append(e);
    }
    doc = d; hooks.dress(); tidy();
    for (const e of art.children) if (e.dataset.g) d.segs[e.dataset.g].html = e.innerHTML;
    hist = [shot()]; pos = 0;
    return true;
  }
  function dump() {
    const used = new Set(), nl = s => /\n*$/.exec(s)[0], parts = [];
    for (const e of art.children) {
      const i = +(e.dataset.g ?? -1), g = used.has(i) ? null : doc.segs[i];
      if (g && e.tagName === g.tag && e.innerHTML === g.html) { used.add(i); parts.push({s: g.raw, i, tail: g.gap}); continue; }
      const s = e.classList.contains('island') ? g?.raw.trimEnd() || '' : toMd(e, g?.raw); if (!s) continue;
      if (g) used.add(i);
      parts.push({s, i: g && e.tagName === g.tag ? i : -1, tail: g ? nl(g.raw) + g.gap : '', own: true});
    }
    let out = doc.pre;
    parts.forEach((p, k) => {
      const next = parts[k + 1], all = p.s + p.tail;
      if (!next) out += p.own && p.i !== doc.segs.length - 1 ? all.trimEnd() + (doc.end || (doc.segs.length ? '' : '\n')) : all;
      else out += p.i >= 0 && next.i === p.i + 1 ? all : all.replace(/\n*$/, '\n\n');
    });
    // 被刪掉的區塊後面若跟著連結定義或註解，保留下來
    doc.segs.forEach((g, i) => { if (!used.has(i) && g.gap.trim()) out = out.replace(/\n*$/, '\n\n') + g.gap.trim() + '\n'; });
    return doc.crlf ? out.replace(/\n/g, '\r\n') : out;
  }

  // ───────── 選取範圍 ─────────
  const sel = () => getSelection();
  const range = () => { const s = sel(); return s.rangeCount && art.contains(s.anchorNode) && art.contains(s.focusNode) ? s.getRangeAt(0) : null; };
  const up = (n, q) => { const e = (n?.nodeType === 1 ? n : n?.parentElement)?.closest(q); return e && e !== art && art.contains(e) ? e : null; };
  const at = q => { const r = range(); return r && up(r.startContainer, q); };
  const caret = (n, o = 0) => { sel().collapse(n, o); };
  const caretIn = e => { const c = e.querySelector(':scope > input'); c ? caret(e, 1) : caret(e, 0); };
  const tops = () => { const r = range(); if (!r) return []; const l = [...art.children].filter(e => r.intersectsNode(e)); return l.length > 1 && !r.collapsed && r.endOffset === 0 && l.at(-1).contains(r.endContainer) && !textBetween(l.at(-1), r.endContainer, 0) ? l.slice(0, -1) : l; };
  const textBetween = (e, n, o) => { const r = document.createRange(); r.setStart(e, 0); r.setEnd(n, o); return r.toString(); };
  function keep(fn) { // 換掉元素之後，把游標放回同一段文字
    const s = sel(), p = [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset]; swap.clear(); fn();
    const f = (n, o) => { while (swap.has(n)) n = swap.get(n); return n && art.contains(n) ? [n, Math.min(o, n.nodeType === 3 ? n.length : n.childNodes.length)] : null; };
    const a = f(p[0], p[1]), b = f(p[2], p[3]); if (a) s.setBaseAndExtent(...a, ...(b || a));
  }
  const rename = (e, tag) => { const n = mk(tag, ...e.childNodes); swap.set(e, n); e.replaceWith(n); return n; };

  // 瀏覽器編輯後常留下 div、span style，這裡整理回乾淨的結構
  const BLOCK = 'p,h1,h2,h3,h4,h5,h6,ul,ol,pre,blockquote,table,hr,div';
  function tidy() {
    const odd = [...art.childNodes].some(n => n.nodeType !== 1 ? n.textContent.trim() : !n.matches(BLOCK) || (n.tagName === 'DIV' && !n.matches('.island,.math')));
    const junk = [...art.querySelectorAll('span:not([class]),font,[style]')].filter(e => !e.closest('.math,.island,pre'));
    const nest = [...art.querySelectorAll('p :is(ul,ol,p,pre,blockquote,table,h1,h2,h3)')].filter(e => !e.closest('.math,.island'));
    if (odd || junk.length || nest.length) keep(() => {
      for (const e of junk) { e.removeAttribute('style'); if (/^(SPAN|FONT)$/.test(e.tagName) && !e.className) e.replaceWith(...e.childNodes); }
      for (const e of nest) { const p = e.closest('p'); if (p && p.contains(e) && p !== e) { const rest = mk('p'); while (e.nextSibling) rest.append(e.nextSibling); p.after(e); if (!blank(rest)) e.after(rest); if (blank(p)) p.remove(); } }
      for (const n of [...art.childNodes]) {
        if (n.nodeType !== 1) { if (!n.textContent.trim()) n.remove(); else { const p = mk('p'); n.replaceWith(p); p.append(n); } }
        else if (n.tagName === 'DIV' && !n.matches('.island,.math')) { if (n.querySelector(':scope > :is(' + BLOCK + ')')) n.replaceWith(...n.childNodes); else rename(n, 'p'); }
        else if (!n.matches(BLOCK)) { if (n.tagName === 'BR') { const p = mk('p'); n.replaceWith(p); p.append(n); } else { const p = mk('p'); n.replaceWith(p); p.append(n); } }
      }
    });
    const last = art.lastElementChild;
    if (!last || !/^(P|H\d|UL|OL)$/.test(last.tagName)) art.append(mk('p', mk('br')));
    for (const p of art.querySelectorAll('p,li,td,th,h1,h2,h3')) if (!p.childNodes.length) p.append(mk('br'));
    art.classList.toggle('empty', art.children.length === 1 && last?.tagName === 'P' && blank(last));
  }

  // ───────── 復原 ─────────
  const path = (n, o) => { const p = [o]; while (n !== art) { p.unshift([...n.parentNode.childNodes].indexOf(n)); n = n.parentNode; } return p; };
  function shot() {
    const c = art.cloneNode(true); for (const m of c.querySelectorAll('.math')) m.replaceChildren();
    const r = range(); return {html: c.innerHTML, sel: r && !up(r.startContainer, '.math') ? path(r.startContainer, r.startOffset) : null};
  }
  function commit() {
    clearTimeout(timer); if (!doc) return;
    tidy(); art.normalize(); const s = shot();
    if (s.html === hist[pos].html) { hist[pos].sel = s.sel || hist[pos].sel; return; }
    hist = [...hist.slice(Math.max(0, pos - 99), pos + 1), s]; pos = hist.length - 1; push();
  }
  function push() { doc.text = dump(); hooks.change(doc.text); }
  function travel(d) {
    commit(); if (!hist[pos + d]) return; pos += d;
    const s = hist[pos]; art.innerHTML = s.html; for (const m of art.querySelectorAll('.math')) hooks.math(m);
    if (s.sel) { let n = art; const p = [...s.sel], o = p.pop(); for (const i of p) n = n.childNodes[i] || n; caret(n, Math.min(o, n.nodeType === 3 ? n.length : n.childNodes.length)); up(n, BLOCK + ',li')?.scrollIntoView({block: 'nearest'}); }
    push(); state();
  }
  // 圖片載入失敗這類「不是使用者改的」變動，不算修改
  function quiet(node, fn) {
    if (!doc) return fn(); const e = [...art.children].find(x => x.contains(node)), g = doc.segs[e?.dataset.g], was = g && g.html === e.innerHTML, same = shot().html === hist[pos]?.html;
    fn(); if (was) g.html = e.innerHTML; if (same) hist[pos] = shot();
  }
  const later = () => { hooks.touch(); clearTimeout(timer); timer = setTimeout(commit, 350); };
  const act = fn => { commit(); if (!range()) { const l = art.lastElementChild; art.focus(); caret(l, blank(l) ? 0 : l.childNodes.length); } fn(); commit(); state(); };

  // ───────── 區塊操作 ─────────
  function lift(items) { // 把清單項目變回段落
    const list = items[0].parentElement, rest = list.cloneNode(false), out = [];
    delete rest.dataset.g; while (items.at(-1).nextElementSibling) rest.append(items.at(-1).nextElementSibling);
    let after = list;
    for (const li of items) {
      li.querySelector(':scope > input')?.remove();
      const p = mk('p'); swap.set(li, p); const more = [];
      for (const n of [...li.childNodes]) if (isList(n)) more.push(n); else if (n.nodeName === 'P') { swap.set(n, p); if (p.childNodes.length) p.append(mk('br')); p.append(...n.childNodes); } else p.append(n);
      if (p.firstChild?.nodeType === 3) p.firstChild.data = p.firstChild.data.replace(/^\s+/, '');
      li.remove(); for (const n of [fill(p), ...more]) { after.after(n); after = n; } out.push(p);
    }
    if (rest.children.length) after.after(rest); if (!list.children.length) list.remove();
    return out;
  }
  const picked = list => { const r = range(); return [...list.children].filter(li => r.intersectsNode(li)); };
  const lines = e => { const c = e.cloneNode(true); for (const b of c.querySelectorAll('br')) b.replaceWith('\n'); return c.textContent.replace(/\n$/, ''); };
  // 選到的東西全部變成段落或標題，回傳那些元素
  function flat() {
    return tops().flatMap(e => {
      if (isList(e)) return lift(picked(e));
      if (e.tagName === 'BLOCKQUOTE') { const k = [...e.children]; swap.set(e, k[0]); e.replaceWith(...k); return k.filter(x => /^(P|H\d)$/.test(x.tagName)); }
      if (e.tagName === 'PRE') { const p = mk('p'); lines(e).split('\n').forEach((l, i) => p.append(...(i ? [mk('br')] : []), l)); swap.set(e, p); e.replaceWith(fill(p)); return [p]; }
      return /^(P|H\d)$/.test(e.tagName) ? [e] : [];
    });
  }
  const setBlock = tag => act(() => keep(() => {
    const same = tops().every(e => e.tagName === tag.toUpperCase());
    for (const e of flat()) rename(e, same ? 'p' : tag);
  }));
  const setQuote = () => act(() => keep(() => {
    const t = tops(), on = t.every(e => e.tagName === 'BLOCKQUOTE'), l = on ? flat() : flat().map(e => rename(e, 'p'));
    if (!on && l.length) { const q = mk('blockquote'); l[0].before(q); q.append(...l); }
  }));
  const setCode = () => act(() => {
    const t = tops(); if (t.every(e => e.tagName === 'PRE')) return keep(flat);
    let l; keep(() => { l = flat(); }); if (!l.length) return;
    const c = mk('code', l.map(lines).join('\n')), p = mk('pre', c); l[0].before(p); for (const e of l) e.remove();
    if (!c.textContent) c.textContent = '\n'; caret(c.firstChild, c.textContent === '\n' ? 0 : c.firstChild.length);
  });
  const box = on => { const i = mk('input'); i.type = 'checkbox'; if (on) i.setAttribute('checked', ''); return i; };
  const setList = kind => act(() => keep(() => {
    const tag = kind === 'ol' ? 'OL' : 'UL', task = kind === 'task', near = at('ul,ol');
    if (near) {
      const isTask = !!near.querySelector(':scope > li > input'), items = picked(near);
      if (near.tagName === tag && isTask === task) return near.parentElement === art ? lift(items) : items.reverse().forEach(outdent);
      const l = near.tagName === tag ? near : rename(near, tag);
      for (const li of l.children) { const i = li.querySelector(':scope > input'); if (task && !i) li.prepend(box(), ' '); if (!task && i) i.remove(); }
      return;
    }
    const l = flat(); if (!l.length) return;
    const prev = l[0].previousElementSibling, join = prev?.tagName === tag && !!prev.querySelector(':scope > li > input') === task, u = join ? prev : mk(tag);
    if (!join) l[0].before(u);
    for (const e of l) { const li = rename(e, 'li'); if (task) { if (li.firstChild?.nodeName === 'BR') li.replaceChildren(); li.prepend(box(), ' '); if (blank2(li)) swap.set(li, li.childNodes[1]); } u.append(li); }
  }));
  const blank2 = li => !li.textContent.trim();
  function indent(li) {
    const p = li.previousElementSibling; if (!p) return;
    let s = p.lastElementChild; if (!isList(s)) { s = li.parentElement.cloneNode(false); delete s.dataset.g; s.removeAttribute('start'); p.append(s); } s.append(li);
  }
  function outdent(li) {
    const list = li.parentElement, host = list.parentElement; if (host.tagName !== 'LI') { lift([li]); return; }
    if (li.nextElementSibling) { const s = list.cloneNode(false); while (li.nextElementSibling) s.append(li.nextElementSibling); li.append(s); }
    host.after(li); if (!list.children.length) list.remove();
  }
  function insertBlocks(nodes) { // 在游標處放進整塊內容
    const r = range(); r.deleteContents(); const top = [...art.children].find(e => e.contains(r.startContainer));
    if (!top) { art.append(...nodes); }
    else if (blank(top) && /^(P|H\d)$/.test(top.tagName)) top.replaceWith(...nodes);
    else {
      r.setEnd(art, [...art.childNodes].indexOf(top) + 1); const rest = r.extractContents(); top.after(...nodes);
      if (/^(PRE|TABLE)$/.test(top.tagName)) top.append(...rest.firstElementChild?.childNodes || []); else for (const e of [...rest.children]) if (!blank(e)) { delete e.dataset.g; nodes.at(-1).after(e); }
      if (blank(top) && /^(P|H\d)$/.test(top.tagName)) top.remove();
    }
    let l = nodes.at(-1); if (/^(HR|DIV|TABLE|PRE)$/.test(l.tagName)) { if (!/^(P|H\d)$/.test(l.nextElementSibling?.tagName)) l.after(mk('p', mk('br'))); if (l.tagName !== 'TABLE') l = l.nextElementSibling; }
    if (l.tagName === 'TABLE') caret(l.rows[0].cells[0], 0); else if (l === nodes.at(-1)) { const z = document.createRange(); z.selectNodeContents(l); z.collapse(false); sel().removeAllRanges(); sel().addRange(z); } else caret(l, 0);
  }
  function insertInline(node) { const r = range(); r.deleteContents(); const last = node.nodeType === 11 ? node.lastChild : node; if (!last) return; r.insertNode(node); r.setStartAfter(last); r.collapse(true); sel().removeAllRanges(); sel().addRange(r); }

  function enter() {
    const r = range(); if (!r) return; if (!r.collapsed) r.deleteContents();
    const n = r.startContainer, pre = up(n, 'pre'), cell = up(n, 'td,th'), li = up(n, 'li');
    if (pre) return codeBreak(pre, r, true);
    if (cell) return insertInline(mk('br'));
    const e = li || up(n, 'p,h1,h2,h3,h4,h5,h6');
    if (!e) { const p = mk('p', mk('br')); const t = art.childNodes[r.startOffset]; n === art ? (t ? t.before(p) : art.append(p)) : n.after?.(p); return caret(p); }
    if (li && blank2(li) && !li.querySelector('img,.math')) { keep(() => outdent(li)); return; }
    const q = up(e, 'blockquote'); if (q && !li && blank(e)) { const rest = q.cloneNode(false); delete rest.dataset.g; while (e.nextSibling) rest.append(e.nextSibling); q.after(e); if (rest.children.length) e.after(rest); if (!q.children.length) q.remove(); return caret(e); }
    const start = !textBetween(e, n, r.startOffset).trim(), t = document.createRange(); t.setStart(n, r.startOffset); t.setEnd(e, e.childNodes.length);
    const more = t.extractContents(), x = mk(li ? 'li' : /^H/.test(e.tagName) && more.textContent.trim() ? e.tagName : 'p', more);
    const had = li && (e.querySelector(':scope > input') || x.querySelector(':scope > input'));
    if (had) { if (!e.querySelector(':scope > input')) e.prepend(box(), ' '); x.querySelector(':scope > input')?.remove(); x.prepend(box(), ' '); if (x.childNodes[2]?.nodeType === 3) x.childNodes[2].data = x.childNodes[2].data.replace(/^\s+/, ''); }
    for (const z of x.querySelectorAll('a,strong,em,code,del,b,i')) if (!z.textContent) z.remove();
    if (!had) fill(x); if (start && !had) fill(e); e.after(x);
    had ? caret(x.childNodes[1], 1) : caretIn(x); x.scrollIntoView({block: 'nearest'});
  }
  function merge(p) { // 段落開頭按退格：接到上一塊後面
    let t = p.previousElementSibling; const empty = blank(p);
    if (/^(HR|DIV)$/.test(t.tagName)) { t.remove(); return; }
    if (isList(t)) while (isList(t)) { t = t.lastElementChild; if (isList(t.lastElementChild)) t = t.lastElementChild; }
    else if (/^(PRE|TABLE|BLOCKQUOTE)$/.test(t.tagName)) t = t.tagName === 'PRE' ? t.querySelector('code') || t : t.tagName === 'TABLE' ? t.rows[t.rows.length - 1].lastElementChild : t.lastElementChild;
    if (t.lastChild?.nodeName === 'BR') t.lastChild.remove();
    const n = t.childNodes.length, join = !t.closest('pre,table') && !isList(t.lastElementChild);
    if (join && !empty) t.append(...p.childNodes); if (join || empty) p.remove();
    fill(t); caret(t, Math.min(n, t.childNodes.length));
  }
  function codeBreak(pre, r, exit) {
    const c = pre.querySelector('code') || pre, b = textBetween(c, r.startContainer, r.startOffset), all = c.textContent, a = all.slice(b.length);
    if (exit && !a.trim() && /(^|\n)$/.test(b) && b.trim()) { const p = mk('p', mk('br')); c.textContent = b.replace(/\n+$/, '') + '\n'; pre.after(p); return caret(p); }
    c.textContent = b + '\n' + (a || '\n'); caret(c.firstChild, b.length + 1);
  }

  // 打字時的 Markdown 捷徑
  function shortcut(e) {
    const r = range(); if (!r?.collapsed || r.startContainer.nodeType !== 3 || up(r.startContainer, 'pre,code')) return;
    const n = r.startContainer, t = n.data.slice(0, r.startOffset), p = up(n, 'p');
    if (e.data === ' ' && p?.parentElement === art && textBetween(p, n, r.startOffset) === t) {
      const k = t.replace(/\u00A0/g, ' '), h = /^(#{1,6}) $/.exec(k), go = fn => { n.data = n.data.slice(k.length); fill(p); caret(p, 0); fn(); return true; };
      if (h) return go(() => setBlock('h' + h[1].length));
      if (/^\[[ xX]?\] $/.test(k)) return go(() => setList('task'));
      if (/^[-*+] $/.test(k)) return go(() => setList('ul'));
      if (/^1[.)] $/.test(k)) return go(() => setList('ol'));
      if (/^> $/.test(k)) return go(setQuote);
    }
    const m = [[/\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, 'strong'], [/~~([^~]+)~~$/, 'del'], [/`([^`]+)`$/, 'code'], [/(?<!\*)\*([^*\s](?:[^*]*[^*\s])?)\*$/, 'em'], [/(?<![\w$\\])\$([^\s$](?:[^$]*[^\s$])?)\$$/, '$']].map(([x, g]) => [x.exec(t), g]).find(x => x[0]);
    if (!m || !'*~`$'.includes(e.data)) return;
    commit(); const z = document.createRange(); z.setStart(n, m[0].index); z.setEnd(n, r.startOffset); z.deleteContents();
    const x = m[1] === '$' ? formula(m[0][1], false) : mk(m[1], m[0][1]); z.insertNode(x);
    const s = document.createTextNode('\u200B'); x.after(s); caret(s, 1); commit(); return true;
  }
  function formula(tex, display) {
    const e = mk(display ? 'div' : 'span'); e.className = 'math'; e.dataset.tex = tex; if (display) e.dataset.big = 1;
    e.dataset.raw = display ? `$$\n${tex}\n$$` : `$${tex}$`; hooks.math(e); return e;
  }

  function paste(e) {
    const d = e.clipboardData; if (!range()) return; e.preventDefault();
    let t = d.getData('text/plain').replace(/\r\n?/g, '\n'), h = d.getData('text/html');
    const pics = [...d.files].filter(f => /^image\//.test(f.type));
    if (pics.length && !t.trim()) return hooks.pics(pics); // 從網頁複製圖片時也會附網址，還是存自己的一份，不怕原網站撤掉
    if (!t && !h) return hooks.say(d.files.length ? '只能貼圖片，其他檔案放不進來' : '剪貼簿是空的');
    commit(); const pre = at('pre');
    if (pre) { const r = range(); r.deleteContents(); insertInline(document.createTextNode(t)); }
    else if (at('td,th')) insertInline(document.createTextNode(t.replace(/\s*\n\s*/g, ' ').trim()));
    else {
      const md = !h || /^(#{1,6} |[-*+] |\d+\. |> |```|\||\$\$)|\$[^$\n]+\$|\*\*[^*\n]+\*\*/m.test(t), f = hooks.clean(md ? marked.parse(t) : h);
      for (const x of f.querySelectorAll('*')) { if (!x.classList.contains('math') && !/^language-/.test(x.className)) x.removeAttribute('class'); x.removeAttribute('data-g'); x.removeAttribute('id'); }
      if (!md) for (const x of f.querySelectorAll('span,font,div,section,article')) if (x.isConnected || x.parentNode) x.replaceWith(...(/^(DIV|SECTION|ARTICLE)$/.test(x.tagName) && !x.querySelector(BLOCK) ? [mk('p', ...x.childNodes)] : x.childNodes));
      const w = mk('div', f), kids = [...w.children].filter(x => !blank(x) || x.tagName === 'HR');
      if (!w.querySelector(BLOCK)) insertInline(mk2(w)); else if (kids.length === 1 && kids[0].tagName === 'P') insertInline(mk2(kids[0]));
      else { const out = []; let p = null; for (const n of [...w.childNodes]) { if (n.nodeType === 1 && n.matches(BLOCK)) { out.push(n); p = null; } else if (n.textContent.trim()) { if (!p) out.push(p = mk('p')); p.append(n); } } insertBlocks(out); }
      hooks.dress();
    }
    commit(); state();
  }
  const mk2 = e => { const f = document.createDocumentFragment(); f.append(...e.childNodes); return f; };

  // ───────── 表格 ─────────
  const table = {
    make: () => act(() => { const row = c => mk('tr', ...[0, 1, 2].map(i => mk(c, c === 'th' ? '標題' + (i + 1) : mk('br')))); insertBlocks([mk('table', mk('thead', row('th')), mk('tbody', row('td'), row('td')))]); }),
    row: () => act(() => { const r = at('tr'), n = mk('tr', ...[...r.cells].map(c => { const x = mk('td', mk('br')); if (c.hasAttribute('align')) x.setAttribute('align', c.getAttribute('align')); return x; })), tb = r.closest('table'); if (r.parentElement.tagName === 'THEAD') { const b = tb.tBodies[0] || tb.appendChild(mk('tbody')); b.prepend(n); } else r.after(n); caret(n.cells[0]); }),
    col: () => act(() => { const c = at('td,th'), i = c.cellIndex; for (const r of c.closest('table').rows) r.cells[i]?.after(mk(r.cells[i].tagName, mk('br'))); caret(c.nextElementSibling); }),
    delrow: () => act(() => { const r = at('tr'), to = r.nextElementSibling || r.previousElementSibling || r.closest('table').rows[0]; if (r.parentElement.tagName === 'THEAD') return hooks.say('標題列不能刪，可以刪整個表格'); r.remove(); caret(to.cells[0]); }),
    delcol: () => act(() => { const c = at('td,th'), i = c.cellIndex, t = c.closest('table'); if (t.rows[0].cells.length < 2) return table.del(); for (const r of [...t.rows]) r.cells[i]?.remove(); caret(t.rows[0].cells[Math.max(0, i - 1)]); }),
    del: () => act(() => { const t = at('table'), p = mk('p', mk('br')); t.replaceWith(p); caret(p); }),
  };
  function tab(e) {
    const c = at('td,th'), li = at('li');
    if (c) { const l = [...c.closest('table').querySelectorAll('td,th')], n = l[l.indexOf(c) + (e.shiftKey ? -1 : 1)]; if (n) { const r = document.createRange(); r.selectNodeContents(n); sel().removeAllRanges(); sel().addRange(r); } else if (!e.shiftKey) table.row(); return true; }
    if (li) { act(() => keep(() => e.shiftKey ? li.parentElement.parentElement !== art && outdent(li) : indent(li))); return true; }
    if (at('pre')) { act(() => insertInline(document.createTextNode('  '))); return true; }
  }

  const inline = cmd => act(() => { document.execCommand('styleWithCSS', false, false); document.execCommand(cmd); });
  const code = () => act(() => {
    const c = at('code'), r = range(); if (c && !c.closest('pre')) return keep(() => c.replaceWith(...c.childNodes));
    if (r.collapsed || tops().length > 1) return hooks.say('先選取同一段裡的文字'); const x = mk('code', r.toString()); r.deleteContents(); r.insertNode(x); sel().selectAllChildren(x);
  });
  const cmds = {
    bold: () => inline('bold'), italic: () => inline('italic'), strike: () => inline('strikeThrough'), code,
    p: () => setBlock('p'), h1: () => setBlock('h1'), h2: () => setBlock('h2'), h3: () => setBlock('h3'), quote: setQuote, pre: setCode,
    ul: () => setList('ul'), ol: () => setList('ol'), task: () => setList('task'), hr: () => act(() => insertBlocks([mk('hr')])),
    table: table.make, row: table.row, col: table.col, delrow: table.delrow, delcol: table.delcol, deltable: table.del, undo: () => travel(-1), redo: () => travel(1),
  };
  // 哪些按鈕該亮
  function state() {
    if (!doc) return; const r = range(); if (!r) return;
    const top = tops()[0], li = at('li'), l = li?.parentElement, task = li?.querySelector(':scope > input');
    hooks.state({bold: !!at('strong,b'), italic: !!at('em,i'), strike: !!at('del,s,strike'), code: !!at('code') && !at('pre'), link: !!at('a'), quote: !!at('blockquote'), pre: !!at('pre'), ul: l?.tagName === 'UL' && !task, ol: l?.tagName === 'OL', task: !!task}, /^H[1-3]$/.test(top?.tagName) ? top.tagName.toLowerCase() : 'p', !!at('table'), pos > 0, pos < hist.length - 1);
  }

  function init(a, h) {
    art = a; hooks = h;
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch {}
    art.addEventListener('compositionstart', () => { composing = true; });
    art.addEventListener('compositionend', () => { composing = false; if (doc) later(); });
    art.addEventListener('input', e => { if (!doc) return; if (composing || e.isComposing) return hooks.touch(); if (e.inputType === 'insertText' && shortcut(e)) return; later(); });
    art.addEventListener('beforeinput', e => {
      if (!doc) return; const t = e.inputType;
      if (t === 'historyUndo' || t === 'historyRedo') { e.preventDefault(); return travel(t === 'historyUndo' ? -1 : 1); }
      if (e.isComposing || composing) return;
      if (t === 'insertParagraph') {
        e.preventDefault(); const p = at('p'), k = p?.parentElement === art && p.textContent.trim(), f = k && /^```([\w+#-]*)$/.exec(k);
        if (f) return act(() => { const c = mk('code', '\n'); if (f[1]) c.className = 'language-' + f[1]; p.replaceWith(mk('pre', c)); caret(c.firstChild, 0); });
        if (k === '---') return act(() => { p.replaceChildren(mk('br')); caret(p); insertBlocks([mk('hr')]); });
        if (k === '$$') return act(() => { p.replaceChildren(mk('br')); caret(p); hooks.ask('math'); });
        act(enter);
      } else if (t === 'insertLineBreak' && at('pre')) { e.preventDefault(); act(() => { const r = range(); r.deleteContents(); codeBreak(at('pre'), r, false); }); }
      else if (t === 'deleteContentBackward' && range()?.collapsed) {
        const r = range(), h = at('h1,h2,h3,h4,h5,h6'), li = at('li'), pre = at('pre'), q = at('blockquote'), b = h || li || pre || at('p');
        if (!b || textBetween(b, r.startContainer, r.startOffset).trim() || (li && r.startOffset > 1 && r.startContainer.nodeType === 3 && r.startContainer.previousSibling?.nodeName !== 'INPUT')) return;
        if (h) { e.preventDefault(); act(() => keep(() => rename(h, 'p'))); }
        else if (li) { e.preventDefault(); act(() => keep(() => outdent(li))); }
        else if (!pre && !q) { if (b.previousElementSibling) { e.preventDefault(); act(() => merge(b)); } }
        else if (pre ? !pre.textContent.trim() : q.firstElementChild === b) { e.preventDefault(); act(() => keep(flat)); }
      } else if (/^format(Bold|Italic|StrikeThrough)$/.test(t)) { e.preventDefault(); cmds[{formatBold: 'bold', formatItalic: 'italic', formatStrikeThrough: 'strike'}[t]](); }
      else if (t === 'insertFromDrop') e.preventDefault();
    });
    art.addEventListener('keydown', e => {
      if (!doc || e.isComposing) return; const k = e.key.toLowerCase(), m = e.ctrlKey || e.metaKey;
      const c = m && !e.altKey && (k === 'z' ? e.shiftKey ? 'redo' : 'undo' : k === 'y' ? 'redo' : k === 'b' ? 'bold' : k === 'i' ? 'italic' : k === 'e' ? 'code' : '');
      if (c) { e.preventDefault(); cmds[c](); } else if (m && k === 'k') { e.preventDefault(); hooks.ask('link'); } else if (k === 'tab' && tab(e)) e.preventDefault();
      else if (m && k === 'enter' && at('pre,table,blockquote')) { e.preventDefault(); act(() => { const p = mk('p', mk('br')); tops().at(-1).after(p); caret(p); }); }
    });
    art.addEventListener('paste', e => { if (doc) paste(e); });
    art.addEventListener('click', e => {
      if (!doc) return; const m = e.target.closest('.math'), i = e.target;
      if (i.matches('input[type=checkbox]') && !i.closest('.island')) { i.toggleAttribute('checked'); setTimeout(() => { i.checked = i.hasAttribute('checked'); commit(); }); }
      else if (m && !m.closest('.island')) hooks.ask('math', m); else if (i.tagName === 'IMG' && !i.closest('.island')) hooks.ask('image', i);
    });
    document.addEventListener('selectionchange', () => { if (doc) state(); });
  }
  return {init, load, dump, quiet, commit, cmds, act, range, at, formula, insertInline, insertBlocks, mk, caret,
    flush: () => { if (doc && timer) commit(); }, get busy() { return composing; }, stop: () => { if (doc) { commit(); doc = null; } }, get on() { return !!doc; }, toMd};
})();
