'use strict';
{
const $ = s => document.querySelector(s), art = $('article'), main = $('main'), ed = $('#ed'), KEY = 'on4g-md';
const SAMPLE = {path: '使用說明.md', text: `# 使用說明

這份說明本身就是一個 Markdown 檔。按「編輯」可以直接在上面改。

## 打開文件

1. **貼上**：把原始碼貼進稿紙，馬上排好版。
2. **開啟檔案**：可以一次選好幾個 \`.md\`。
3. **開啟資料夾**：整個專案一起讀，文件之間的連結和圖片都能用。

電腦上也可以把檔案或資料夾拖進視窗。

> 沒登入時，內容只在這個分頁裡讀，不會上傳，關掉就清掉。

## 編輯和存檔

按 **編輯** 會請你用 onlte 帳號登入，之後點哪裡就改哪裡。你沒動過的段落，原始碼會原封不動。

- 行首打 \`#\`、\`-\`、\`1.\`、\`[]\`、\`>\` 再按空白鍵，會變成標題、清單、待辦、引用
- 選取文字再按工具列，可以加粗體、連結、程式碼
- 點公式或圖片可以修改它
- 想看原始碼，切到「原始碼」

寫的時候會自動存草稿。按「儲存」會記成一個版本，放在「我的文件」，換一台裝置登入也在。

- **版本紀錄**：用分支圖看每一版改了什麼、別人的修改從哪裡合進來，隨時可以還原
- **兩台裝置一起改**：改不同段會自動合在一起，改到同一段才問你
- **圖片**：編輯時直接貼上、從電腦拖進來，或按圖片按鈕選照片。照片會先縮小、去掉拍攝地點，只有看得到這份文件的人才看得到
- **資料夾**：按「新資料夾」，把文件按住左邊的六個點拖進去，或用「移到資料夾」。備份也會照資料夾分
- **排順序**：在「我的文件」按住左邊的六個點，上下拖
- **分支**：分一份出來慢慢改，原本的不會動。可以拉原文的最新內容，改好再合併回去
- **修改建議**：分享時可以開放別人提出修改，你看過再決定要不要合併。沒採用的也留著，隨時可以翻出來看
- **分享**：平常只有你看得到，要給別人看再建立連結，隨時可以收回

## 看文件的時候

| 想做的事 | 怎麼做 |
|---|---|
| 跳到某一節 | 點清單裡的「大綱」 |
| 找一個詞 | 用搜尋框，會找所有打開的檔案，登入後連「我的文件」一起找 |
| 看原始碼 | 按「原始碼」 |
| 下載、存成 PDF | 上方的兩個按鈕，手機在「⋯」裡 |
| 字太小 | 按「A＋」 |

## 支援的格式

- [x] 表格、待辦清單、刪除線
- [x] 程式碼上色與複製
- [x] UTF-8 與 Big5 編碼
- [x] LaTeX 數學公式
- [ ] Mermaid 圖（目前顯示原文）

行內公式像 $e^{i\\pi} + 1 = 0$ 寫在兩個 \`$\` 中間，獨立一行用 \`$$\`：

$$
\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}
$$

\`\`\`python
def hello(name):
    # 程式碼右上角可以複製
    return f"你好，{name}"
\`\`\`
`};
let files = [], cloud = [], me = null, owner = null, cur = '', editing = false, mode = 'visual', vis = null, raw = false, shared = null, fs = 17, marks = [], at = -1, heads = [], timer;
const pics = new Map();

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const say = (t, ms = 3500) => { const s = $('#say'); s.textContent = t; s.hidden = false; try { s.hidePopover(); s.showPopover(); } catch {} clearTimeout(timer); timer = setTimeout(() => s.hidden = true, ms); }; // popover：小視窗開著時也看得到
const copy = t => navigator.clipboard.writeText(t).then(() => say('已複製'), () => say('瀏覽器不允許複製，請長按選取'));
const nav = on => { document.body.classList.toggle('nav', on); $('#menu').setAttribute('aria-expanded', on); };
const keyOf = f => f.id ? 'id:' + f.id : f.key, now = () => [...files, ...cloud].find(f => keyOf(f) === cur);
// sessionStorage：關掉分頁就清掉（公用電腦也安全）；登入來回跳轉時內容還在
const save = () => { if (shared) return keepAsk(); Visual.flush(); try { sessionStorage.setItem(KEY, JSON.stringify({files, drafts: cloud.filter(f => f.dirty), opened: [...opened], owner, cur, editing, mode})); return true; } catch { return false; } };
const isMd = p => /\.(md|markdown|mdown|mkd|mdx|txt)$/i.test(p), isPic = p => /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i.test(p);

// 相對路徑：先照所在資料夾找，再從專案根目錄找，最後只比檔名
function find(href, has, all) {
  let p; try { p = decodeURIComponent(new URL(href, 'http://x/' + full(now()).split('/').map(encodeURIComponent).join('/')).pathname).slice(1); } catch { return; }
  if (has(p)) return p;
  const root = full(now()).split('/')[0] + '/' + p; if (has(root)) return root;
  const same = all().filter(x => x.split('/').pop() === p.split('/').pop());
  return same.length === 1 ? same[0] : undefined;
}
const OWN = /^\/img\/[0-9a-f]{24}\.(png|jpg|webp|gif)$/, picUrl = src => shared ? '/s/' + shared + src : src; // 存在這裡的圖；分享頁走分享連結，收回就看不到
const isRel = h => h && !/^([a-z][a-z\d+.-]*:|\/\/|#)/i.test(h);

const clean = html => DOMPurify.sanitize(html, {RETURN_DOM_FRAGMENT: true, SANITIZE_NAMED_PROPS: true, FORBID_TAGS: ['style', 'form', 'button', 'select', 'textarea', 'video', 'audio', 'dialog'], FORBID_ATTR: ['style', 'srcset', 'contenteditable']});
const base = f => f.path.split('/').pop().replace(/\.(md|markdown|mdown|mkd|txt)$/i, '') || '未命名';
const label = () => { const f = now(); $('#path').textContent = f ? f.path : ''; if (f?.id && f.folder && !shared) $('#path').append(el('small', 'where', f.folder)); };
function render() {
  const f = now(); if (!f) { cur = ''; editing = false; }
  const src = editing && mode === 'source';
  $('#start').hidden = !!f; $('#doc').hidden = !f;
  document.body.classList.toggle('editing', editing); document.body.classList.toggle('split', src); if (!src) document.body.classList.remove('prev');
  for (const [id, on] of [['path', !editing || shared], ['name', editing && !shared], ['src', !editing], ['copy', !editing], ['down', !editing], ['pdf', !editing], ['edit', !editing && (!shared || askable()), ], ['quit', editing && shared], ['sendask', editing && shared], ['share', !!me && !shared], ['fork', !!shared && !!f && !editing && !A.own], ['branch', !!f?.id && !shared && !editing], ['move', !!f?.id && !shared && !editing], ['log', !!f?.id && !shared], ['done', editing && !shared], ['save', editing && !shared], ['tools', editing], ['ed', src]]) $('#' + id).hidden = !on;
  label(); $('#src').setAttribute('aria-pressed', raw);
  if (f && editing && $('#name').value !== f.path) $('#name').value = f.path;
  $('#edit').textContent = shared ? A.asks[0]?.state === 'open' ? '繼續改' : '提出修改' : '編輯'; note();
  document.title = f ? base(f) : 'Markdown 瀏覽器'; // 存 PDF 時瀏覽器拿這個當檔名
  body(); list(); stat();
  if (f && editing) { if (mode === 'source' && ed.value !== f.text) ed.value = f.text; mark(); }
}
function body() {
  const f = now(), on = !!f && editing && mode === 'visual';
  Visual.stop(); vis = null; heads = []; art.contentEditable = on ? 'true' : 'false'; art.classList.remove('empty');
  document.body.classList.toggle('visual', on);
  if (on) {
    vis = f; if (Visual.load(f.text)) { outline(); find2(); return; }
    vis = null; mode = 'source'; say('這份檔案的格式比較特別，先用原始碼編輯'); return render();
  }
  art.replaceChildren();
  if (f && raw && !editing) { const p = el('pre', '', f.text); p.id = 'raw'; art.append(p); }
  else if (f) {
    let text = f.text; const fm = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/.exec(text);
    if (fm) text = text.slice(fm[0].length);
    art.append(clean(marked.parse(text)));
    if (fm) { const d = el('details', 'fm'); d.append(el('summary', '', '文件屬性'), el('pre', '', fm[1])); art.prepend(d); }
    dress();
  }
  outline(); find2();
}
const headText = h => { if (!h.querySelector('.math')) return h.textContent; const c = h.cloneNode(true); for (const m of c.querySelectorAll('.math')) m.replaceWith(m.dataset.tex); return c.textContent; };
function dress() { // 編輯中（vis）不加外框和按鈕，免得混進內容
  for (const m of art.querySelectorAll('.math')) if (!m.childNodes.length) drawMath(m);
  heads = [...art.querySelectorAll('h1,h2,h3,h4,h5,h6')];
  const seen = {};
  if (!vis) for (const h of heads) {
    let s = headText(h).trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
    const n = seen[s] = (seen[s] ?? -1) + 1; h.dataset.slug = n ? s + '-' + n : s;
  }
  for (const i of art.querySelectorAll('input')) i.type === 'checkbox' ? i.disabled = !vis || !!i.closest('.island') : i.remove();
  if (!vis) for (const t of art.querySelectorAll('table')) { const w = el('div', 'scroll'); t.replaceWith(w); w.append(t); }
  for (const p of art.querySelectorAll('pre')) {
    const c = p.querySelector('code'), lang = c && /language-([\w+#-]+)/.exec(c.className)?.[1];
    if (lang && !c.dataset.highlighted && hljs.getLanguage(lang) && c.textContent.length < 60000) hljs.highlightElement(c);
    if (vis) continue;
    const w = el('div', 'code'), b = el('button', '', '複製'); b.onclick = () => copy(p.textContent);
    p.replaceWith(w); w.append(p, b);
  }
  for (const i of art.querySelectorAll('img:not([data-src])')) {
    let src = i.getAttribute('src') || ''; if (src.startsWith(location.origin + '/img/')) src = src.slice(location.origin.length); if (OWN.test(src)) { i.dataset.src = src; i.src = picUrl(src); continue; }
    const k = isRel(src) && find(src, p => pics.has(p), () => [...pics.keys()]);
    i.dataset.src = src; if (k) i.src = pics.get(k); else if (isRel(src) || !src) noImage(i);
  }
  for (const a of art.querySelectorAll('a[href]')) if (/^https?:/i.test(a.getAttribute('href'))) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
}
const noImage = i => Visual.quiet(i, () => { const s = el('span', 'noimg', '圖片無法顯示：' + (i.alt || i.dataset.src)); s.dataset.src = i.dataset.src; s.dataset.alt = i.alt; s.contentEditable = 'false'; i.replaceWith(s); });
art.addEventListener('error', e => { if (e.target.tagName === 'IMG' && e.target.isConnected) noImage(e.target); }, true);
function jump(id) {
  try { id = decodeURIComponent(id); } catch {}
  const t = heads.find(h => h.dataset.slug === id.toLowerCase()) || document.getElementById('user-content-' + id) || art.querySelector('[name="user-content-' + CSS.escape(id) + '"]');
  t ? t.scrollIntoView() : say('找不到這個段落');
}
async function open(key) {
  let f = [...files, ...cloud].find(x => keyOf(x) === key); if (!f) return;
  if (f.id && !f.dirty) try { await fresh(f); } catch (e) { if (f.text == null) return say(e.message); }
  cur = key; raw = editing = false; if (f.folder) opened.add(f.folder); render(); main.scrollTop = 0; if (query() && marks.length) step(0); save();
}
art.onclick = e => {
  const a = e.target.closest('a[href]'); if (!a) return;
  const h = a.getAttribute('href');
  if (vis) { e.preventDefault(); if ((e.ctrlKey || e.metaKey) && /^https?:/i.test(h)) window.open(h, '_blank', 'noopener'); return; }
  if (h[0] === '#') { e.preventDefault(); h.length > 1 ? jump(h.slice(1)) : main.scrollTop = 0; }
  else if (isRel(h)) {
    e.preventDefault();
    const all = [...files, ...cloud], p = find(h, x => all.some(f => full(f) === x), () => all.map(full));
    if (!p) return say('「' + h + '」還沒打開，用「資料夾」一起讀就能連過去');
    const i = h.indexOf('#'); open(keyOf(all.find(f => full(f) === p))).then(() => { if (i > 0) jump(h.slice(i + 1)); });
  }
};

const count = (t, q) => t.toLowerCase().split(q).length - 1, query = () => $('#q').value.trim().toLowerCase();
// 還沒打開過的文件內容在伺服器上，由伺服器找；打開過的用手上這份（可能有還沒存的修改）
let far = {q: '', map: {}}, asked = '';
const seek = (f, q) => { const names = count(full(f), q), r = f.text != null ? {n: count(f.text, q), s: snip(f.text, q)} : far.q === q && far.map[f.id] || {n: 0, s: ''}; return {n: r.n + names, s: r.s}; };
function snip(t, q) { const i = t.toLowerCase().indexOf(q); if (i < 0) return ''; const a = Math.max(t.lastIndexOf('\n', i - 1) + 1, i - 14); return (a && t[a - 1] !== '\n' ? '…' : '') + t.slice(a, i + q.length + 60).split('\n')[0]; }
function quote(s, q) { // 找到的那一句，拿掉行首的記號，把字標出來
  const b = el('small', 'snip'), t = s.replace(/^\s*(#{1,6}\s+|[-*+>]\s+(\[[ x]\]\s+)?|\d+[.)]\s+|\|\s*)/i, ''), u = t.toLowerCase().includes(q) ? t : s, i = u.toLowerCase().indexOf(q);
  if (i < 0) b.textContent = u; else b.append(u.slice(0, i), el('mark', '', u.slice(i, i + q.length)), u.slice(i + q.length)); return b;
}
async function seekFar() {
  const q = asked = query(); if (!q || !me || shared || far.q === q && !far.bad) return;
  let next; try { next = {q, map: await api('POST', '', {q}, '/api/search')}; } catch { next = {q, map: {}, bad: true}; }
  if (asked === q) { far = next; list(); }
}
let drag = null, folders = [], opened = new Set(); // 資料夾預設收合，打開過的記在這個分頁
const full = f => f.folder ? f.folder + '/' + f.path : f.path;
// 拖把手調順序；鍵盤用上下鍵。文件拖過資料夾標題就換資料夾，資料夾只和資料夾換
function grip(row, name, sel, done) {
  const g = el('button', 'grip'), near = d => { let x = row; do x = d < 0 ? x.previousElementSibling : x.nextElementSibling; while (x && sel && !x.matches(sel)); return x; }; g.append(icon('grip')); g.setAttribute('aria-label', '調整「' + name + '」的順序，拖曳或按上下鍵'); g.title = '拖曳調整順序';
  const into = () => { const box = row.parentElement; let h = row; for (const x of box.querySelectorAll('.into')) x.classList.remove('into'); if (!sel) { while (h && !h.matches('.folder')) h = h.previousElementSibling; h?.classList.add('into'); } };
  g.onpointerdown = e => { if (e.button) return; e.preventDefault(); g.focus(); g.setPointerCapture(e.pointerId); drag = {off: e.clientY - row.getBoundingClientRect().top}; row.classList.add('drag'); if (sel) row.parentElement.classList.add('sorting'); };
  g.onpointermove = e => {
    if (!drag) return; const nav = $('#nav'), box = nav.getBoundingClientRect(); if (e.clientY < box.top + 50) nav.scrollTop -= 12; else if (e.clientY > box.bottom - 50) nav.scrollTop += 12;
    row.style.transform = ''; const mid = e.clientY - drag.off + row.offsetHeight / 2, half = x => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; };
    for (let x; (x = near(-1)) && mid < half(x);) row.after(x); for (let x; (x = near(1)) && mid > half(x);) row.before(x); // 搬鄰居、不搬自己，手指才不會放掉
    into(); row.style.transform = `translateY(${e.clientY - drag.off - row.getBoundingClientRect().top}px)`;
  };
  g.onpointerup = g.onpointercancel = () => { if (!drag) return; drag = null; const box = row.parentElement; box.classList.remove('sorting'); done(box); };
  g.onkeydown = e => { const d = {ArrowUp: -1, ArrowDown: 1}[e.key]; if (!d) return; e.preventDefault(); const x = near(d); if (!x) return; d < 0 ? row.after(x) : row.before(x); const {id, folder} = row.dataset; done(row.parentElement, true); $(id ? `#cloud [data-id="${id}"] .grip` : `#cloud [data-folder="${CSS.escape(folder)}"] .grip`)?.focus(); };
  return g;
}
async function reorder(box, show) {
  const ids = [], went = []; let g = box.querySelector('.folder')?.dataset.folder || ''; // 拖到最上面算第一個資料夾
  for (const x of box.children) if (x.dataset.folder != null) g = x.dataset.folder; else if (x.dataset.id) { ids.push(x.dataset.id); const f = cloud.find(f => f.id === x.dataset.id); if ((f.folder || '') !== g) went.push([f, f.folder || '', g]); }
  const was = cloud.map(f => f.id), set = new Set(ids), by = new Map(cloud.map(f => [f.id, f])); let k = 0; // 收合的沒畫出來，留在原位
  cloud = cloud.map(f => set.has(f.id) ? by.get(ids[k++]) : f); for (const [f, , to] of went) { f.folder = to; if (show && to) opened.add(to); }
  label(); list(); save();
  for (const [f, from, to] of went) try { await api('PUT', '/' + f.id + '/folder', {folder: to}); if (!show) say(to ? '已移到「' + to + '」' : '已移出資料夾'); } catch (e) { f.folder = from; label(); list(); return say('沒搬成功：' + e.message); }
  if (cloud.map(f => f.id).join() !== was.join()) try { await api('PUT', '', {ids: cloud.map(f => f.id)}, '/api/order'); } catch (e) { say('順序沒存到：' + e.message); }
}
async function reorderFolders(box) {
  const was = folders.join('\n'); folders = [...box.querySelectorAll('.folder:not(.rest)')].map(x => x.dataset.folder); list(); if (folders.join('\n') === was) return;
  try { await api('PUT', '', {order: folders}, '/api/folders'); } catch (e) { say('順序沒存到：' + e.message); }
}
function head(g, n, q) { // 資料夾標題；g 空的是「沒放資料夾」
  const row = el('div', 'folder' + (g ? '' : ' rest')), on = q || opened.has(g), b = el(g ? 'button' : 'div', 'fname'); row.dataset.folder = g;
  if (g) b.append(icon(on ? 'folderopen' : 'folder')); b.append(el('span', '', g || '沒放資料夾')); if (g) b.append(el('small', '', n)); if (!g) { row.append(b); return row; }
  b.title = g; b.setAttribute('aria-expanded', !!on); b.onclick = () => { if (q) return; opened.has(g) ? opened.delete(g) : opened.add(g); list(); save(); $(`#cloud [data-folder="${CSS.escape(g)}"] .fname`)?.focus(); };
  const m = el('button', 'fmore'); m.append(icon('more')); m.setAttribute('aria-label', '整理資料夾「' + g + '」'); m.onclick = () => editFolder(g);
  if (!q && folders.length > 1) row.append(grip(row, g, '.folder:not(.rest)', reorderFolders)); row.append(b, m); return row;
}
function list() {
  if (drag) return;
  const q = query();
  for (const [box, all, mine] of [[$('#files'), files], [$('#cloud'), cloud, true]]) {
    box.replaceChildren(); const got = new Map(q ? all.map(f => [f, seek(f, q)]) : []), hit = f => !q || got.get(f).n, dirs = mine ? [...new Set([...folders, ...cloud.map(f => f.folder || '')])].filter(Boolean) : [];
    for (const g of [...dirs, '']) { const inside = all.filter(f => !mine || (f.folder || '') === g); if (dirs.length && (!q || inside.some(hit))) box.append(head(g, inside.filter(hit).length, q)); if (g && !q && !opened.has(g)) continue;
    for (const f of inside) {
      const {n, s} = got.get(f) || {}; if (q && !n) continue;
      const on = keyOf(f) === cur, row = el('div', 'file' + (on ? ' on' : '')), b = el('button', 'open', f.path.split('/').pop()), d = el('button', 'del', '✕');
      const sub = [f.path.split('/').slice(0, -1).join('/'), f.dirty ? '未儲存' : mine && !f.saved && '草稿', mine && f.asks > 0 && f.asks + ' 個修改建議', mine && f.of && '「' + f.of.replace(/\.md$/i, '') + '」的分支', mine && f.shared && '分享中', mine && new Date(f.updated * 1000).toLocaleDateString('zh-TW'), q && n + ' 處'].filter(Boolean).join(' · ');
      if (s) b.append(quote(s, q)); if (sub) b.append(el('small', '', sub));
      if (on) b.setAttribute('aria-current', 'true');
      b.onclick = () => { open(keyOf(f)); nav(false); };
      d.setAttribute('aria-label', (mine ? '刪除 ' : '移除 ') + f.path);
      d.onclick = async () => {
        if (mine) { if (f.shared && !confirm('「' + f.path + '」正在分享，刪除後連結會失效。要刪除嗎？')) return; if (f.dirty) await push(f, true); try { await api('DELETE', '/' + f.id, {}); } catch (e) { if (e.status !== 404) return say(e.message); } f.gone = true; cloud = cloud.filter(x => x !== f); say('已移到「最近刪除」，可以救回來'); }
        else if (f.dirty && !confirm('「' + f.path + '」有還沒儲存的修改，要移除嗎？')) return;
        else files = files.filter(x => x !== f);
        render(); save();
      };
      if (g) row.classList.add('in'); if (mine) row.dataset.id = f.id; if (mine && !q && (cloud.length > 1 || dirs.length)) row.append(grip(row, f.path, '', reorder)); row.append(b, d); box.append(row);
    } }
    const busy = mine && q && me && all.some(f => f.text == null) && (far.q !== q ? '還在找其他文件…' : far.bad && '沒打開過的文件暫時搜不到，等一下再試一次');
    if (busy) box.append(el('p', 'more', busy)); else if (!box.children.length) box.append(el('p', '', q ? '沒有符合的檔案' : '還沒有存任何文件'));
  }
  $('#localbox').hidden = !files.length; $('#cloudbox').hidden = !me || shared; $('#who').hidden = !me; $('#who').textContent = me || '';
}
function outline() {
  const box = $('#toc'), min = Math.min(...heads.map(h => +h.tagName[1])); box.replaceChildren();
  $('#tochead').hidden = !heads.length;
  heads.forEach(h => { const b = el('button', '', headText(h)); b.style.paddingLeft = 10 + (h.tagName[1] - min) * 14 + 'px'; b.onclick = () => { nav(false); h.scrollIntoView(); }; box.append(b); });
  spy();
}
function spy() {
  let i = -1; const top = main.getBoundingClientRect().top + 60;
  for (const h of heads) { if (h.getBoundingClientRect().top > top) break; i++; }
  [...$('#toc').children].forEach((b, n) => b.classList.toggle('on', n === Math.max(i, 0)));
}
let tick; main.onscroll = () => { tick ||= requestAnimationFrame(() => { tick = 0; spy(); }); };

function find2() {
  if (vis) { marks = []; $('#hits').hidden = true; return; }
  for (const m of art.querySelectorAll('mark.hit')) m.replaceWith(...m.childNodes);
  art.normalize(); marks = []; at = -1;
  const q = query(); $('#hits').hidden = !q || !!vis || !now(); if (!q || vis) return;
  const w = document.createTreeWalker(art, NodeFilter.SHOW_TEXT), nodes = [];
  while (w.nextNode()) if (!w.currentNode.parentElement.closest('.code>button,.math')) nodes.push(w.currentNode);
  for (let n of nodes) for (let i; marks.length < 2000 && (i = n.data.toLowerCase().indexOf(q)) >= 0;) {
    const hit = n.splitText(i); n = hit.splitText(q.length);
    const m = el('mark', 'hit'); hit.replaceWith(m); m.append(hit); marks.push(m);
  }
  step(0);
}
function step(d) {
  marks[at]?.classList.remove('now');
  if (marks.length) { at = d ? (at + d + marks.length) % marks.length : 0; marks[at].classList.add('now'); marks[at].closest('details')?.setAttribute('open', ''); marks[at].scrollIntoView({block: 'center'}); }
  $('#hits span').textContent = marks.length ? `本頁 ${at + 1} / ${marks.length}` : '本頁沒有';
}
let wait; const seekNow = e => { if (e.isComposing) return; clearTimeout(wait); wait = setTimeout(() => { list(); find2(); seekFar(); }, 220); }; // 注音還在選字時先不找
$('#q').oninput = seekNow; $('#q').addEventListener('compositionend', () => seekNow({}));
$('#q').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) step(e.shiftKey ? -1 : 1); };
$('#next').onclick = () => step(1); $('#prev').onclick = () => step(-1);

function decode(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(buf);
  try { return new TextDecoder('utf-8', {fatal: true}).decode(buf); } catch { return new TextDecoder('big5').decode(buf); }
}
function add(list) {
  for (const f of list) { const i = files.findIndex(x => x.path === f.path); f.key = files[i]?.key || crypto.randomUUID(); i < 0 ? files.push(f) : files[i] = f; }
  files.sort((a, b) => a.path.localeCompare(b.path, 'zh-Hant'));
  raw = editing = false; $('#q').value = '';
  const first = list.find(f => /(^|\/)readme\.md$/i.test(f.path)) || list[0];
  cur = keyOf(first); render(); main.scrollTop = 0; nav(false);
  const kept = save(); if (list.length > 1 || !kept) say(`打開了 ${list.length} 個檔案` + (kept ? '' : '。檔案太大，重新整理後要再開一次'));
}
async function take(items) { // [{path, file}]
  items = items.filter(x => !/(^|\/)(node_modules|\.git|\.venv|__pycache__)\//.test(x.path));
  const texts = []; let bad = 0;
  for (const {path, file} of items) {
    if (isPic(path)) { if (pics.has(path)) URL.revokeObjectURL(pics.get(path)); pics.set(path, URL.createObjectURL(file)); }
    else if (isMd(path) || (items.length === 1 && file.size < 5e6)) try { texts.push({path, text: decode(await file.arrayBuffer())}); } catch { bad++; }
  }
  if (texts.length) add(texts); else { say(bad ? '檔案讀取失敗' : '裡面沒有 Markdown 檔'); if (cur) render(); }
}
for (const [btn, inp] of [['#bfile', '#ffile'], ['#bdir', '#fdir']]) {
  $(btn).onclick = () => $(inp).click();
  $(inp).onchange = e => { const l = [...e.target.files].map(f => ({path: f.webkitRelativePath || f.name, file: f})); e.target.value = ''; if (l.length) take(l); };
}
$('#bdir').hidden = !('webkitdirectory' in $('#fdir'));

async function walk(en, out) {
  if (en.isFile) out.push({path: en.fullPath.slice(1), file: await new Promise((r, j) => en.file(r, j))});
  else if (!/^(node_modules|\.git|\.venv)$/.test(en.name)) {
    const rd = en.createReader();
    for (let l; (l = await new Promise((r, j) => rd.readEntries(r, j))).length;) for (const x of l) await walk(x, out);
  }
}
const hasFiles = e => e.dataTransfer?.types.includes('Files');
const allPics = l => l.length > 0 && [...l].every(x => /^image\//.test(x.type));
addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); document.body.classList.toggle('put', editing && !!me && allPics(e.dataTransfer.items)); document.body.classList.add('drop'); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', async e => {
  if (!hasFiles(e)) return; e.preventDefault(); document.body.classList.remove('drop');
  if (editing && me && allPics(e.dataTransfer.files)) { const c = vis && (document.caretPositionFromPoint?.(e.clientX, e.clientY) || document.caretRangeFromPoint?.(e.clientX, e.clientY)), r = document.createRange(), n = c && (c.offsetNode || c.startContainer); if (n && art.contains(n)) { const p = (n.nodeType === 1 ? n : n.parentElement).closest('p,h1,h2,h3,h4,h5,h6'); if (p && art.contains(p)) { r.selectNodeContents(p); r.collapse(false); } else r.setStart(n, c.offset ?? c.startOffset); /* 放在那一段後面，不把句子切開 */ return addPics(e.dataTransfer.files, {r}); } return addPics(e.dataTransfer.files); }
  const ens = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean), out = [];
  try { for (const en of ens) await walk(en, out); take(out); } catch { say('檔案讀取失敗'); }
});

const home = () => { cur = ''; editing = false; nav(false); render(); save(); $('#text').focus(); };
const drop = on => { $('#drop').hidden = !on; $('#new').setAttribute('aria-expanded', !!on); };
$('#new').onclick = e => { e.stopPropagation(); drop($('#drop').hidden); }; addEventListener('click', () => drop(false));
$('#bpaste').onclick = home; $('#logo').onclick = () => shared ? location.href = '/' : home();
$('#sfile').onclick = () => $('#bfile').click(); $('#sdir').onclick = () => $('#bdir').click(); $('#sdir').hidden = !('webkitdirectory' in $('#fdir'));
$('#bblank').onclick = $('#sblank').onclick = () => { let p = '未命名.md'; for (let i = 2; [...files, ...cloud].some(f => f.path === p); i++) p = '未命名 ' + i + '.md'; add([{path: p, text: ''}]); $('#edit').click(); };
function show() {
  const text = $('#text').value; if (!text.trim()) return say('還沒貼上內容');
  const h = /^#{1,6}\s+(.+)$/m.exec(text)?.[1].replace(/[\\/:*?"<>|#`*\[\]]/g, '').trim().slice(0, 40) || '貼上的文件';
  let p = h + '.md'; for (let i = 2; files.some(f => f.path === p && f.text !== text); i++) p = h + ' ' + i + '.md';
  $('#text').value = ''; add([{path: p, text}]);
}
$('#ok').onclick = show; $('#help').onclick = () => add([{...SAMPLE}]);
$('#text').onpaste = () => { if (!$('#text').value.trim()) setTimeout(() => { if ($('#text').value.trim()) show(); }); };

// ---- 登入、編輯、存檔 ----
async function api(method, path = '', data, root = '/api/docs') {
  let r; try { r = await fetch(root + path, {method, headers: data ? {'Content-Type': 'application/json'} : {}, body: data && JSON.stringify(data)}); } catch { throw Error('連不上伺服器，內容還在這個分頁'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401) { me = null; $('#login').hidden = false; } throw Object.assign(Error(j.error || '伺服器忙碌中，請再試一次'), {status: r.status, conflict: j.conflict}); }
  return j;
}
function login() {
  if (!save() && !confirm('內容太大，登入回來後要重新打開檔案。要繼續嗎？')) { editing = false; return render(); }
  going = true; location.href = 'https://sso.onlte.com/?redirect=' + encodeURIComponent(location.origin + (shared ? '/s/' + shared : '/'));
}
let going = false, late;
$('#login').onclick = login;
$('#edit').onclick = () => { if (shared) startAsk(); editing = true; raw = false; if (!me) return login(); render(); save(); main.scrollTop = 0; if (!now().text) art.focus(); };
const setMode = m => { if (mode === m) return; Visual.stop(); mode = m; render(); main.scrollTop = 0; save(); };
$('#mv').onclick = () => setMode('visual'); $('#ms').onclick = () => setMode('source');
$('#done').onclick = () => { Visual.flush(); const f = now(); editing = false; render(); main.scrollTop = 0; save(); if (f.dirty || f.id && !f.saved) push(f, true); };
$('#view').onclick = () => { $('#view').setAttribute('aria-pressed', document.body.classList.toggle('prev')); };
const mark = () => {
  const f = now(), b = $('#save'); $('#sendask').disabled = !f.dirty; const kept = !!f.id && !f.dirty && f.saved; b.disabled = busy === 2 || kept; b.textContent = busy === 2 ? '儲存中' : kept ? '已儲存' : '儲存'; stat();
  $('#mv').setAttribute('aria-pressed', mode === 'visual'); $('#ms').setAttribute('aria-pressed', mode === 'source');
};
const soon = (f, fn) => { f.dirty = true; mark(); auto(f); clearTimeout(late); late = setTimeout(() => { if (now() === f) fn?.(); list(); save(); }, 250); };
ed.oninput = () => { const f = now(); f.text = ed.value; soon(f, () => { if (editing && mode === 'source') body(); }); };
$('#name').oninput = () => { const f = now(); f.path = $('#name').value; soon(f); };
ed.onkeydown = e => { if (e.key === 'Tab' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ed.setRangeText('  ', ed.selectionStart, ed.selectionEnd, 'end'); ed.oninput(); } };
// 存檔一次只跑一個，排隊來：commit＝記成一個版本，否則只是自動存草稿
let busy = 0, queue = Promise.resolve(), autoT, since = 0, trouble = '';
const push = (f, commit, label) => queue = queue.then(() => send(f, commit, label)).catch(e => { console.error(e); return false; });
const store = () => { const f = now(); if (!f || !editing) return; Visual.flush(); if (shared) return $('#sendask').click(); if (!me) return login(); f.hold = false; return push(f, true); };
function auto(f) { if (shared) return; // 停筆 3 秒就存；一直打也最多 20 秒存一次
  since ||= Date.now(); clearTimeout(autoT);
  autoT = setTimeout(() => { if (Visual.busy) return auto(f); since = 0; if (f.dirty && !f.hold && me) push(f, false); }, Math.max(0, Math.min(3000, since + 20000 - Date.now())));
}
function stat() {
  const f = now(); $('#stat').textContent = !f || !editing || !me ? '' : trouble || (busy === 1 ? '自動儲存中' : f.hold ? '等你決定' : f.id && !f.dirty && !f.saved ? '草稿已存' : '');
}
async function send(f, commit, label) {
  const here = () => now() === f, flush = () => { if (here() && !Visual.busy) Visual.flush(); };
  flush(); if (!me || f.gone) return false;
  if (f.id && !f.dirty && (f.saved || !commit)) return true;
  busy = commit ? 2 : 1; if (here() && editing) mark();
  try {
    for (let n = 0; n < 8; n++) {
      if (!f.id && f.path.includes('/')) { const i = f.path.lastIndexOf('/'); f.folder = f.path.slice(0, i); f.path = f.path.slice(i + 1) || '未命名.md'; if (here() && editing) $('#name').value = f.path; } // 從電腦資料夾打開的，照原本的資料夾放
      const sent = {name: f.path, text: f.text, commit: !!commit}; if (!f.id) sent.folder = f.folder || ''; if (label) sent.label = label;
      let r;
      try { r = f.id ? await api('PUT', '/' + f.id, {...sent, rev: f.rev}) : await api('POST', '', sent); }
      catch (e) {
        if (e.conflict) { if (await combine(f)) continue; f.hold = true; return false; }
        if (e.status !== 404 || !f.id) throw e;
        const on = here(); cloud = cloud.filter(x => x !== f); files.push(f); // 在別的地方刪掉了：留在這個分頁，問要不要另存
        for (const k of ['id', 'rev', 'saved', 'shared', 'base', 'baseName', 'up', 'of', 'asks']) delete f[k];
        f.key = crypto.randomUUID(); f.dirty = true; if (on) cur = f.key;
        if (confirm('「' + f.path + '」已經在別的地方刪除。要存成新的一份嗎？')) continue;
        f.hold = true; return false;
      }
      flush(); const on = here(), same = f.text === sent.text && f.path === sent.name;
      files = files.filter(x => x !== f); if (!cloud.includes(f)) cloud.unshift(f);
      Object.assign(f, {id: r.id, rev: r.rev, updated: r.updated, saved: r.saved && same, shared: r.shared, up: r.up, of: r.of, folder: r.folder, base: sent.text, baseName: r.name, dirty: !same}); if (same) f.path = r.name;
      if (r.folder && !folders.includes(r.folder)) { folders.push(r.folder); opened.add(r.folder); } if (on) cur = keyOf(f); trouble = '';
      if (r.warn) say(r.warn); else if (commit) say(label || '已儲存');
      return same || !commit;
    }
    throw Error('另一邊一直在改，等一下會再試');
  } catch (e) {
    trouble = e.status === 401 ? '登入過期' : '還沒存到';
    if (e.status === 401) say('登入過期了，按「登入」後再存，內容會留著'); else if (commit || e.status) say(e.message);
    if (e.status !== 401 && f.dirty) setTimeout(() => f.dirty && !f.hold && push(f, false), 15000); // 斷線時內容還在，過一下再試
    return false;
  } finally {
    busy = 0; if (here() && editing) { if (!f.dirty && $('#name').value !== f.path) $('#name').value = f.path; mark(); } stat(); $('#log').hidden = !now()?.id || !!shared; list(); note(); save();
  }
}
// 別的地方也改過：伺服器用 git 三方合併；同一段都改了才問
async function combine(f) {
  let prefer;
  for (let n = 0; n < 8; n++) {
    const mine = f.text, m = await api('POST', '/' + f.id + '/merge', {base: f.base ?? '', text: mine, prefer});
    if (m.conflicts) { prefer = await clash(m.parts); if (!prefer) return false; continue; }
    if (now() === f && !Visual.busy) Visual.flush();
    if (f.text !== mine || Visual.busy) { await new Promise(r => setTimeout(r, 300)); continue; } // 合併時又打了字，用新的再合一次
    if (f.path === f.baseName) f.path = m.name;
    swap(f, m.text); Object.assign(f, {rev: m.rev, base: m.theirs, baseName: m.name, dirty: true});
    say('別的地方也改過，已經合在一起'); return true;
  }
  return false;
}
const clash = (parts, names = ['這裡', '另一邊'], why = '這份文件在別的地方也改過。其他段落已經合好，只剩下面這裡要你決定。') => new Promise(done => {
  const box = $('#cparts'); box.replaceChildren(); $('#clash p').textContent = why; $('#clash [data-p=mine]').textContent = '用' + names[0] + '的'; $('#clash [data-p=theirs]').textContent = '用' + names[1] + '的';
  for (const p of parts || []) for (const [k, t] of [[names[0], p.mine], [names[1], p.theirs]]) { const d = el('div', 'part'); d.append(el('b', '', k), el('p', '', t.trim() || '（刪掉了）')); box.append(d); }
  const c = $('#clash'); let pick = ''; c.onclick = e => { const b = e.target.closest('[data-p]'); if (b) { pick = b.dataset.p; c.close(); } };
  c.onclose = () => done(pick); c.showModal(); c.scrollTop = 0;
});
// 換掉內容，游標和捲動位置盡量留在原地
function swap(f, text) {
  if (now() !== f) { f.text = text; return; }
  const top = main.scrollTop, r = vis && Visual.range(), b = r && [...art.children].find(x => x.contains(r.startContainer)), focus = document.activeElement;
  let i, was, off; if (b) { i = [...art.children].indexOf(b); was = b.textContent; const x = document.createRange(); x.setStart(b, 0); x.setEnd(r.startContainer, r.startOffset); off = x.toString().length; }
  let a = ed.selectionStart; const old = ed.value; if (old.slice(0, a) !== text.slice(0, a)) a += text.length - old.length;
  Visual.stop(); vis = null; f.text = text; render(); main.scrollTop = top;
  if (mode === 'source' && editing) { if (focus === ed) ed.setSelectionRange(Math.max(0, a), Math.max(0, a)); return; }
  if (!b || !vis) return;
  const kids = [...art.children], t = kids.filter(x => x.textContent === was).sort((x, y) => Math.abs(kids.indexOf(x) - i) - Math.abs(kids.indexOf(y) - i))[0] || kids[Math.min(i, kids.length - 1)]; if (!t) return;
  const w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT); art.focus({preventScroll: true}); Visual.caret(t, 0);
  while (w.nextNode()) { const n = w.currentNode; if (n.parentElement.closest('.math')) { off -= n.length; continue; } if (off <= n.length) { Visual.caret(n, Math.max(0, off)); return; } off -= n.length; Visual.caret(n, n.length); }
}
async function fresh(f) { // 拿最新的；這段時間開始打字就算了，存檔時會合併
  const d = await api('GET', '/' + f.id); if (f.dirty) return;
  f.asks = d.asks ?? f.asks; f.up = d.up; f.of = d.of; f.folder = d.folder; const changed = f.text != null && f.text !== d.text; Object.assign(f, {rev: d.rev, updated: d.updated, saved: d.saved, shared: d.shared, base: d.text, baseName: d.name, path: d.name});
  if (changed) swap(f, d.text); else f.text = d.text;
}
document.addEventListener('visibilitychange', () => {
  const f = now(); if (!me || !f || shared) return;
  if (document.hidden) { Visual.flush(); if (f.dirty && !f.hold && editing) push(f, false); } else if (f.id && !f.dirty) fresh(f).then(() => { list(); note(); if (editing) mark(); }, () => {});
});
addEventListener('online', () => { const f = now(); if (f?.dirty && !f.hold && editing) push(f, false); });
$('#save').onclick = store;
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && editing) { e.preventDefault(); store(); } });
addEventListener('beforeunload', e => { if (!going && [...files, ...cloud].some(f => f.dirty)) e.preventDefault(); });
addEventListener('pageshow', () => { going = false; });
$('#menu').onclick = () => nav(!document.body.classList.contains('nav')); $('#shade').onclick = () => nav(false);
addEventListener('keydown', e => { if (e.key === 'Escape') { nav(false); drop(false); more(false); } });
$('#clear').onclick = () => { if (files.some(f => f.dirty) && !confirm('有還沒儲存的修改，要全部移除嗎？')) return; files = []; for (const u of pics.values()) URL.revokeObjectURL(u); pics.clear(); render(); save(); };
$('#src').onclick = () => { raw = !raw; render(); main.scrollTop = 0; };

// ---- 排版編輯的工具列與小視窗 ----
Visual.init(art, {
  clean, dress, math: drawMath, say,
  touch: () => { if (vis && !vis.dirty) { vis.dirty = true; mark(); } },
  change: t => { if (!vis || vis.text === t) return; vis.text = t; heads = [...art.querySelectorAll('h1,h2,h3,h4,h5,h6')]; if (now() === vis) soon(vis, outline); else vis.dirty = true; },
  state: (on, block, inTable, undo, redo) => {
    for (const b of document.querySelectorAll('#fmt [data-c]')) { const c = b.dataset.c; if (c in on || /^h\d$/.test(c)) b.setAttribute('aria-pressed', c === block || !!on[c]); }
    $('#tbl').hidden = !inTable; $('[data-c=undo]').disabled = !undo; $('[data-c=redo]').disabled = !redo;
  },
  ask, pics: l => addPics(l),
});
$('#tools').onmousedown = e => { if (e.target.closest('button')) e.preventDefault(); }; // 不讓按鈕搶走游標
$('#tools').addEventListener('click', e => { const c = e.target.closest('[data-c]')?.dataset.c; if (!c) return; /^(link|image|math)$/.test(c) ? ask(c) : Visual.cmds[c](); });
const okUrl = u => { u = u.trim(); if (/^[\w-]+(\.[\w-]+)*\.(com|org|net|tw|io|dev|edu|gov|app|me|cc)([\/?#:]|$)/i.test(u)) u = 'https://' + u; return u && !(/^[a-z][a-z\d+.-]*:/i.test(u) && !/^(https?|mailto|tel):/i.test(u)) ? u : ''; };
let asking = null;
function ask(kind, node) {
  const V = Visual; V.flush(); let r = V.range()?.cloneRange(); const a = kind === 'link' ? V.at('a') : null; node ||= a;
  asking = {kind, node, r}; const L = {link: ['連結', '網址', '顯示文字'], image: ['圖片', '圖片網址', '圖片說明'], math: ['數學公式', 'LaTeX', '']}[kind];
  $('#box h2').textContent = L[0]; $('#b1l').textContent = L[1]; $('#b2l').textContent = L[2];
  const m = kind === 'math'; $('#b1').hidden = m; $('#bm').hidden = !m; $('#b2').hidden = $('#b2l').hidden = m || kind === 'link' && !node && !!r && !r.collapsed; $('#bmore').hidden = !m; $('#bdel').hidden = !node;
  $('#b1').value = node && !m ? node.getAttribute(kind === 'link' ? 'href' : 'data-src') || node.getAttribute('src') || '' : ''; $('#b2').value = node && !m ? kind === 'link' ? node.textContent : node.alt : '';
  $('#bm').value = m ? node ? node.dataset.tex : r && !r.collapsed ? r.toString() : '' : ''; $('#bbig').checked = m && node ? !!node.dataset.big : false; preview();
  $('#bpics').hidden = kind !== 'image'; $('#fpic').multiple = !node; if (kind === 'image') $('#b1l').textContent = node ? '圖片網址' : '或貼圖片網址';
  $('#box').showModal(); (m ? $('#bm') : kind === 'image' && !node ? $('#bpic') : $('#b1')).focus();
}
const preview = () => { const e = $('#bshow'); e.dataset.tex = $('#bm').value || '\\text{ }'; e.dataset.raw = $('#bm').value; $('#bbig').checked ? e.dataset.big = 1 : delete e.dataset.big; drawMath(e); };
$('#bm').oninput = $('#bbig').onchange = preview;
const back = () => { const {r} = asking; art.focus({preventScroll: true}); if (r) { const s = getSelection(); s.removeAllRanges(); s.addRange(r); } };
$('#bno').onclick = () => { $('#box').close(); back(); };
$('#bdel').onclick = () => { $('#box').close(); back(); const {kind, node} = asking; Visual.act(() => { const p = node.parentElement; kind === 'link' ? node.replaceWith(...node.childNodes) : node.tagName === 'DIV' ? node.replaceWith(Visual.mk('p', Visual.mk('br'))) : node.remove(); if (p !== art) Visual.caret(p, p.childNodes.length); }); };
$('#bok').onclick = () => {
  const {kind, node, r} = asking, V = Visual, text = $('#b2').value.trim();
  if (kind === 'math') {
    const tex = $('#bm').value.trim(), big = $('#bbig').checked; if (!tex) return say('還沒輸入公式');
    $('#box').close(); back();
    return V.act(() => {
      const e = V.formula(big ? tex.replace(/\n\s*\n/g, '\n') : tex.replace(/\s*\n\s*/g, ' '), big);
      if (node && (node.tagName === e.tagName)) { node.replaceWith(e); return; }
      if (node) { if (node.tagName === 'DIV') { const p = V.mk('p', e); node.replaceWith(p); V.caret(p, 1); return; } const x = document.createRange(); x.selectNode(node); getSelection().removeAllRanges(); getSelection().addRange(x); }
      big ? V.insertBlocks([e]) : V.insertInline(e);
    });
  }
  const u = okUrl($('#b1').value); if (!u) return say('請輸入 https:// 開頭的網址');
  $('#box').close(); back();
  V.act(() => {
    if (kind === 'image') { const i = V.mk('img'); i.alt = text; i.src = u; node ? node.replaceWith(i) : V.insertInline(i); dress(); }
    else if (node) { node.setAttribute('href', u); if (text && text !== node.textContent) node.textContent = text; }
    else if (r && !r.collapsed) document.execCommand('createLink', false, u);
    else { const a = V.mk('a', text || u); a.setAttribute('href', u); V.insertInline(a); }
  });
};

// ---- 圖片：先在瀏覽器縮小（順便去掉照片裡的拍攝地點），再存到自己的帳號 ----
async function shrink(file) {
  if (file.type === 'image/gif') { if (file.size > 5e6) throw Error('GIF 太大，上限 5 MB'); return file; } // 重畫會變成不動的
  const u = URL.createObjectURL(file), i = new Image(); i.src = u;
  try {
    await i.decode(); const w = i.naturalWidth, h = i.naturalHeight; if (!w || !h) throw 0;
    const k = Math.min(1, 1800 / w, Math.sqrt(9e6 / (w * h)), 16000 / h), c = el('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); // 長截圖只看寬度，字才不會糊
    const g = c.getContext('2d'), make = (type, q) => new Promise(r => c.toBlob(r, type, q)); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height);
    const flat = q => { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return make('image/jpeg', q); };
    let b = await (/jpe?g|hei[cf]/.test(file.type) ? make('image/jpeg', .86) : make('image/webp', .92)); // 截圖、去背圖用 webp；不會做 webp 的瀏覽器會給 png
    if (!b || b.size > 3e6) b = await flat(.82); if (!b || b.size > 5e6) b = await flat(.6); if (!b) throw 0; return b;
  } catch { throw Error('這張圖片讀不出來，換成 JPG 或 PNG 再試'); } finally { URL.revokeObjectURL(u); }
}
async function upload(file) {
  const b = await shrink(file); let r; try { r = await fetch('/api/img', {method: 'POST', headers: {'Content-Type': b.type}, body: b}); } catch { throw Error('連不上伺服器，圖片沒有放進去'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Error(j.error || '圖片沒有放進去，請再試一次'); return j.url;
}
async function addPics(list, spot = {}) {
  const l = [...list].filter(x => /^image\//.test(x.type)), f = now(); if (!l.length) return say('只能放圖片'); if (!editing || !me) return say('先按「編輯」，再放圖片');
  const r = spot.r || (vis && Visual.range()?.cloneRange()), urls = []; let bad = '';
  for (const [k, x] of l.entries()) { say('正在放圖片…' + (l.length > 1 ? ` ${k + 1} / ${l.length}` : ''), 60000); try { urls.push(await upload(x)); } catch (e) { bad = e.message; } }
  while (Visual.busy) await new Promise(r => setTimeout(r, 150)); // 注音還在選字，等一下
  if (!urls.length) return say(bad); if (now() !== f || !editing) return say('文件已經換了，圖片沒有放進去');
  if (!vis) { const t = urls.map(u => `![圖片](${u})`).join('\n\n'); ed.focus(); if (!document.execCommand('insertText', false, t)) { ed.setRangeText(t, ed.selectionStart, ed.selectionEnd, 'end'); ed.dispatchEvent(new Event('input')); } }
  else {
    const V = Visual, made = urls.map(u => { const i = V.mk('img'); i.alt = '圖片'; i.setAttribute('src', u); return i; }), last = made.at(-1); art.focus({preventScroll: true});
    if (r && art.contains(r.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    V.act(() => {
      if (spot.node?.isConnected) { last.alt = spot.node.alt; spot.node.replaceWith(last); }
      else if (V.at('li,td,th,blockquote')) for (const i of made) V.insertInline(i);
      else { V.insertBlocks(made.map(i => V.mk('p', i))); const p = last.closest('p'); let n = p.nextElementSibling; if (!/^(P|H\d)$/.test(n?.tagName)) p.after(n = V.mk('p', V.mk('br'))); V.caret(n, 0); } // 圖自己一段，游標到下一段繼續寫
      dress();
    });
    last.addEventListener('load', () => last.scrollIntoView({block: 'nearest'}), {once: true});
  }
  say(bad ? `放好 ${urls.length} 張，其他的沒成功：${bad}` : urls.length > 1 ? `放好 ${urls.length} 張圖片` : '圖片放好了');
}
$('#bpic').onclick = () => $('#fpic').click();
$('#fpic').onchange = e => { const l = [...e.target.files]; e.target.value = ''; if (!l.length) return; const {node, r} = asking; $('#box').close(); addPics(l, {node, r}); };
addEventListener('paste', e => { // 排版編輯由 Visual 處理
  const l = [...e.clipboardData?.files || []].filter(x => /^image\//.test(x.type)); if (!l.length || e.defaultPrevented || e.clipboardData.getData('text/plain').trim()) return;
  if (editing && e.target === ed) { e.preventDefault(); addPics(l); } else if (!editing) say(now() ? '先按「編輯」，再貼圖片' : '先開一份文件、按「編輯」，再貼圖片');
});
$('#box').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && (e.target.matches('#b1,#b2') || e.target.id === 'bm' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); $('#bok').click(); } });

// ---- 版本紀錄 ----
for (const b of document.querySelectorAll('dialog .x')) b.onclick = () => b.closest('dialog').close();
for (const d of document.querySelectorAll('dialog:not(#clash):not(#box)')) d.addEventListener('mousedown', e => { if (e.target === d) d.close(); });
const when = t => { const d = new Date(t * 1000), n = new Date(), day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()), k = Math.round((day(n) - day(d)) / 864e5), hm = d.toLocaleTimeString('zh-TW', {hour: '2-digit', minute: '2-digit', hour12: false}); return (k === 0 ? '今天' : k === 1 ? '昨天' : d.toLocaleDateString('zh-TW', {year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric', month: 'long', day: 'numeric'})) + ' ' + hm; };
let H = null; // {f, all, v, d, full}
$('#log').onclick = () => openLog();
async function openLog(seq) {
  const f = now(); more(false); Visual.flush(); if (f.dirty && !f.hold) await push(f, false);
  try { const [all, asks, mine] = await Promise.all(['versions', 'asks', 'branches'].map(x => api('GET', '/' + f.id + '/' + x))); H = {f, all, asks: [...mine.map(b => ({...b, state: 'branch', mine: true, note: b.name, doc: b.id})), ...asks]}; } catch (e) { return say(e.message); }
  $('#hist').classList.remove('show'); $('#hist').showModal(); hlist();
  const v = H.all.find(x => x.seq === seq) || innerWidth > 760 && H.all[0]; if (v) pick(v); else $('#hview').classList.add('none');
}
// 分支圖：主線是每一版，分支和別人的修改從當時那一版岔出去，合併後接回主線
function hlist() {
  const box = $('#hlist'), rows = H.all.map(v => ({v, at: v.at})), spot = n => rows.findIndex(r => r.v?.seq === n); box.replaceChildren();
  if (H.f.dirty || !H.f.saved) box.append(el('p', '', '目前的草稿還沒記成版本。按「儲存」，或停筆 10 分鐘就會記下來。'));
  for (const a of [...H.asks].sort((x, y) => x.at - y.at)) { const base = spot(a.seq), to = a.merged ? spot(a.merged) : -1; if (base < 0) continue; let k = to >= 0 ? to + 1 : rows.findIndex(r => r.at <= a.at); if (k < 0 || k > base) k = base; rows.splice(k, 0, {a, at: a.at}); }
  const ends = [], lines = [];
  rows.forEach((r, i) => { if (!r.a) return; const top = r.a.merged ? spot(r.a.merged) : i, end = spot(r.a.seq); let n = ends.findIndex(e => e <= top); if (n < 0) n = ends.length < 4 ? ends.push(0) - 1 : 3; ends[n] = Math.max(ends[n], end); r.lane = n + 1; lines.push({node: i, top, end, lane: n + 1, state: r.a.state}); });
  const pad = 26 + ends.length * 15;
  rows.forEach((r, i) => {
    const {v, a} = r, b = r.b = el('button', v && v === H.v ? 'on' : '', v ? v.label || when(v.at) : a.mine ? '分支「' + a.note + '」' : a.author + (a.state === 'open' ? ' 提出修改' : ' 的修改')); b.style.paddingLeft = pad + 'px';
    const s = v ? [v.label && when(v.at), v === H.all[0] && '最新', v === H.all.at(-1) && '第一版'] : [{open: '等你看', merged: '已合併', closed: '沒有採用', branch: a.ahead ? '有修改還沒合併' : '還沒改過'}[a.state], a.state !== 'merged' && when(a.at)], t = s.filter(Boolean).join('，');
    if (v?.label) b.classList.add('named'); if (a) b.classList.add('ask', a.state); if (t) b.append(el('small', '', t)); if (a?.note && !a.mine) b.append(el('small', '', a.note));
    b.onclick = () => { if (v) pick(v); else if (a.state === 'branch') { $('#hist').close(); goto(a.doc); } else if (a.state === 'merged') pick(H.all.find(x => x.seq === a.merged)); else { $('#hist').close(); openAsks(H.f, true).then(() => { const x = Q.all.find(y => y.id === a.id); if (x && x.state !== 'merged') pickAsk(x); }); } };
    box.append(b);
  });
  if (!H.all.length) box.append(el('p', '', '還沒有任何版本')); H.g = {rows, lines}; graph();
}
function graph() { // 列高不固定，排好之後才量位置畫線
  const box = $('#hlist'); box.querySelector('svg')?.remove(); if (!H?.g || !box.offsetHeight || !H.g.rows.length) return;
  const NS = 'http://www.w3.org/2000/svg', g = document.createElementNS(NS, 'svg'), {rows, lines} = H.g, x = n => 13 + n * 15, y = i => rows[i].b.offsetTop + 21, put = (tag, cls, o) => { const e = document.createElementNS(NS, tag); e.setAttribute('class', cls); for (const k in o) e.setAttribute(k, o[k]); g.append(e); };
  g.setAttribute('class', 'graph'); g.setAttribute('aria-hidden', 'true'); g.setAttribute('width', x(5)); g.setAttribute('height', box.scrollHeight);
  const main = rows.flatMap((r, i) => r.v ? [y(i)] : []); put('path', 'l', {d: `M${x(0)} ${main[0]}V${main.at(-1)}`});
  for (const l of lines) { const a = x(0), b = x(l.lane), n = y(l.node), e = y(l.end), t = l.state === 'merged' ? y(l.top) : 0; put('path', 'l ' + l.state, {d: (t ? `M${a} ${t}C${b} ${t} ${b} ${(t + n) / 2} ${b} ${n}` : `M${b} ${n}`) + `V${Math.max(n, e - 22)}C${b} ${e - 6} ${a + 6} ${e} ${a} ${e}`}); }
  rows.forEach((r, i) => put('circle', 'd ' + (r.a ? r.a.state : r.v === H.v ? 'now' : ''), {cx: x(r.lane || 0), cy: y(i), r: r.a ? 5 : 6}));
  box.append(g);
}
new ResizeObserver(() => { if ($('#hist').open) graph(); }).observe($('#hlist'));
async function pick(v) {
  const h = H; h.v = v; hlist(); $('#hist').classList.add('show'); $('#hview').classList.remove('none');
  $('#hname').value = v.label; $('#hback2').hidden = v === h.all[0] && h.f.saved && !h.f.dirty; $('#hdoc').replaceChildren(el('p', 'wait', '讀取中'));
  try { const d = await api('GET', '/' + h.f.id + '/versions/' + v.seq); if (H === h && h.v === v) { h.d = d; h.full = false; hdraw(); } } catch (e) { say(e.message); }
}
function hdraw() {
  $('#hdiff').setAttribute('aria-pressed', !H.full); $('#hfull').setAttribute('aria-pressed', !!H.full);
  const box = $('#hdoc'); box.replaceChildren(); box.scrollTop = 0;
  if (H.full) return box.append(piece(H.d.text));
  if (H.v === H.all.at(-1)) box.append(el('p', 'wait', '這是第一版，整份都是新的。'), piece(H.d.text));
  else diff(box, H.d.before, H.d.text, H.all[H.all.indexOf(H.v) + 1].name !== H.v.name ? '只改了檔名，現在叫「' + H.v.name + '」。' : '內容和前一版一樣。');
}
function diff(box, before, text, same) {
  const parts = compare(blocks(before), blocks(text)); if (!parts.some(p => p.t !== '=')) return box.append(el('p', 'wait', same));
  parts.forEach((p, i) => {
    if (p.t === '=') { const n = p.a.length, show = i ? 1 : 0, tail = i < parts.length - 1 ? 1 : 0; if (n <= show + tail + 1) { box.append(piece(p.a.join('\n\n'))); return; }
      if (show) box.append(piece(p.a[0])); const b = el('button', 'fold', `中間 ${n - show - tail} 段沒有改`); b.onclick = () => b.replaceWith(piece(p.a.slice(show, n - tail).join('\n\n'))); box.append(b); if (tail) box.append(piece(p.a.at(-1))); return; }
    const d = el('div', p.t === '-' ? 'gone' : 'new'); d.setAttribute('aria-label', p.t === '-' ? '刪掉的' : '新增的'); d.append(piece(p.a.join('\n\n'))); box.append(d);
    const q = d.previousElementSibling; if (p.t === '+' && q?.className === 'gone' && parts[i - 1].a.length === 1 && p.a.length === 1) spot(q, d);
  });
}
const blocks = t => { const m = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/.exec(t), a = m ? ['```yaml\n' + m[0].trim() + '\n```'] : []; for (const k of marked.lexer(m ? t.slice(m[0].length) : t)) if (k.type === 'list') for (const i of k.items) a.push(i.raw.replace(/\n+$/, '')); else if (k.raw.trim()) a.push(k.raw.replace(/\n+$/, '')); return a; };
function compare(a, b) { // 逐段比對 → [{t: '=' | '-' | '+', a: [段落…]}]
  const out = [], put = (t, x) => { if (out.at(-1)?.t === t) out.at(-1).a.push(x); else out.push({t, a: [x]}); };
  let s = 0, e = 0; while (s < a.length && s < b.length && a[s] === b[s]) put('=', a[s++]);
  while (e < a.length - s && e < b.length - s && a.at(-1 - e) === b.at(-1 - e)) e++;
  const x = a.slice(s, a.length - e), y = b.slice(s, b.length - e), w = y.length + 1; let i = 0, j = 0;
  if (x.length * y.length < 4e6) {
    const L = new Uint16Array((x.length + 1) * w); for (let p = x.length - 1; p >= 0; p--) for (let q = y.length - 1; q >= 0; q--) L[p * w + q] = x[p] === y[q] ? L[(p + 1) * w + q + 1] + 1 : Math.max(L[(p + 1) * w + q], L[p * w + q + 1]);
    while (i < x.length && j < y.length) if (x[i] === y[j]) { put('=', x[i++]); j++; } else if (L[(i + 1) * w + j] >= L[i * w + j + 1]) put('-', x[i++]); else put('+', y[j++]);
  }
  while (i < x.length) put('-', x[i++]); while (j < y.length) put('+', y[j++]);
  for (let k = a.length - e; k < a.length; k++) put('=', a[k]);
  return out;
}
function spot(p, q) { // 改了一段：把真正不同的字標出來
  const a = p.textContent, b = q.textContent; let s = 0, e = 0; while (s < a.length && a[s] === b[s]) s++; while (e < Math.min(a.length, b.length) - s && a.at(-1 - e) === b.at(-1 - e)) e++;
  if (s + e < Math.max(a.length, b.length) * .25) return;
  for (const [box, end] of [[p, a.length - e], [q, b.length - e]]) {
    const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), l = []; let at = 0;
    while (w.nextNode()) { const n = w.currentNode, x = Math.max(s, at), y = Math.min(end, at + n.length); if (x < y && !n.parentElement.closest('.math')) l.push([n, x - at, y - at]); at += n.length; }
    for (const [n, x, y] of l) { const r = document.createRange(); r.setStart(n, x); r.setEnd(n, y); r.surroundContents(el('span', 'spot')); }
  }
}
function piece(md) { // 排版一小段，給版本紀錄用
  const d = el('div', 'piece'), m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/.exec(md); d.append(clean(marked.parse(m ? md.slice(m[0].length) : md)));
  for (const x of d.querySelectorAll('.math')) drawMath(x); for (const x of d.querySelectorAll('input')) x.disabled = true; for (const x of d.querySelectorAll('a')) { x.target = '_blank'; x.rel = 'noopener noreferrer'; }
  for (const x of d.querySelectorAll('img')) if (OWN.test(x.getAttribute('src'))) x.src = picUrl(x.getAttribute('src')); else if (!/^https?:/i.test(x.getAttribute('src'))) x.replaceWith(el('span', 'noimg', '圖片：' + (x.alt || x.getAttribute('src'))));
  return d;
}
$('#hdiff').onclick = () => { H.full = false; hdraw(); }; $('#hfull').onclick = () => { H.full = true; hdraw(); };
$('#hback').onclick = () => $('#hist').classList.remove('show');
$('#hname').onchange = async () => { const v = H.v, label = $('#hname').value.trim(); if (label === v.label) return; try { await api('PUT', '/' + H.f.id + '/versions/' + v.seq, {label}); v.label = label; hlist(); say(label ? '已取名' : '已移除名稱'); } catch (e) { say(e.message); } };
$('#hname').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) e.target.blur(); };
$('#hback2').onclick = async () => {
  const {f, v, d} = H; $('#hback2').disabled = true;
  if (await push(f, true)) { swap(f, d.text); f.path = d.name; f.dirty = true; if (await push(f, true, '還原到 ' + (v.label || when(v.at)))) $('#hist').close(); render(); } // 先把現在的記成一版，還原錯了也找得回來
  else say('現在的內容還沒存好，先不還原'); $('#hback2').disabled = false;
};

// ---- 分享 ----
let S = null, days = 30;
const until = t => t ? new Date(t * 1000).toLocaleDateString('zh-TW', {year: 'numeric', month: 'long', day: 'numeric'}) + ' 到期' : '不會到期';
$('#share').onclick = async () => {
  const f = now(); Visual.flush(); S = {f, token: null, edit: false}; days = 30;
  if (f.id) try { Object.assign(S, await api('GET', '/' + f.id + '/share')); } catch (e) { return say(e.message); }
  if (S.token) days = !S.until ? 0 : null;
  sdraw(); $('#sharebox').showModal(); (S.token ? $('#scopy') : $('#son')).focus();
};
function sdraw() {
  const on = !!S.token, f = S.f;
  $('#sinfo').textContent = on ? '拿到連結的人不用登入就能看，' + (S.edit ? '想改要先提出，由你決定。' : '但不能改。') + until(S.until) + '。' : '現在只有你看得到。建立連結後，拿到連結的人不用登入就能看，但不能改。';
  $('#surl').hidden = !on; $('#slink').value = on ? location.origin + '/s/' + S.token : ''; $('#sdl').textContent = on ? '改期限（從今天重新算）' : '連結可以用多久';
  $('#snote').textContent = on ? f.dirty || !f.saved ? '你有還沒儲存的修改，按「儲存」後對方才看得到。' : '對方看到的是你最後儲存的版本，看不到版本紀錄。登入的人可以開一份自己的分支，收回連結後那一份還會在。' : f.id ? '會先儲存現在的內容。' : '會先存到你的「我的文件」。';
  $('#son').hidden = on; $('#soff').hidden = !on; $('#sedit').checked = S.edit; $('#sasks').hidden = !on;
  for (const b of $('#sdays').children) b.setAttribute('aria-pressed', days === +b.dataset.d);
}
async function shareSet(on, more = {}) {
  const {f} = S; if (on && !S.token) { f.hold = false; if (!await push(f, true)) return say('還沒存好，沒有建立連結'); }
  try { Object.assign(S, await api('PUT', '/' + f.id + '/share', {on, edit: S.edit, ...(S.token ? {} : {days: days || null}), ...more})); f.shared = !!S.token; if (!on) days = 30; sdraw(); list(); return true; } catch (e) { say(e.message); }
}
$('#son').onclick = async () => { $('#son').disabled = true; await shareSet(true); $('#son').disabled = false; };
$('#soff').onclick = async () => { if (await shareSet(false)) say('已收回，原本的連結打不開了'); };
$('#sdays').onclick = async e => { const b = e.target.closest('[data-d]'); if (!b) return; days = +b.dataset.d; if (S.token) { if (await shareSet(true, {days: days || null})) say('期限已更新'); } else sdraw(); };
$('#sedit').onchange = async () => { S.edit = $('#sedit').checked; if (!S.token) return; if (!await shareSet(true)) { S.edit = !S.edit; sdraw(); } };
$('#sasks').onclick = () => { $('#sharebox').close(); openAsks(S.f); };
$('#scopy').onclick = () => copy($('#slink').value); $('#slink').onfocus = e => e.target.select();

// ---- 修改建議：提的那一邊（分享頁）----
let A = {own: false, edit: false, seq: 0, asks: [], text: ''};
const ASK = () => KEY + '-ask-' + shared, askable = () => A.edit && !A.own;
// 草稿只放這個分頁：登入跳轉、重新整理都還在，關掉就清掉
const keepAsk = () => { const f = now(); Visual.flush(); try { f && editing ? sessionStorage.setItem(ASK(), JSON.stringify({text: f.dirty ? f.text : null, seq: f.seq, who: me})) : sessionStorage.removeItem(ASK()); return true; } catch { return false; } };
function startAsk() { // 之前送過、還沒處理的，就接著那份改
  const f = now(), o = A.asks[0]?.state === 'open' ? A.asks[0] : A.again; A.again = null; if (editing) return; f.seq = A.seq; if (o) { f.text = o.text; f.seq = o.seq; } f.from = f.text;
}
function stopAsk() { const f = now(); Visual.stop(); vis = null; editing = false; f.dirty = false; f.text = A.text; render(); save(); main.scrollTop = 0; }
$('#quit').onclick = () => { if (now().dirty && !confirm('放棄這次的修改嗎？')) return; stopAsk(); };
$('#sendask').onclick = () => { Visual.flush(); const f = now(); if (!f.dirty || f.text === f.from) return say('還沒有改任何地方'); if (!me) return login(); $('#snotein').value = A.asks[0]?.state === 'open' ? A.asks[0].note : ''; $('#sendbox').showModal(); };
$('#sno').onclick = () => $('#sendbox').close();
$('#snotein').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('#sgo').click(); } };
$('#sgo').onclick = async () => {
  const f = now(); $('#sgo').disabled = true;
  try { Object.assign(A, await api('PUT', '/' + shared + '/ask', {seq: f.seq, text: f.text, note: $('#snotein').value}, '/api/share')); $('#sendbox').close(); stopAsk(); say('已送出，等作者看過'); }
  catch (e) { if (e.status === 401) { $('#sendbox').close(); if (confirm('登入過期了，要重新登入嗎？修改會留著。')) login(); } else say(e.message); }
  $('#sgo').disabled = false;
};
function note() { // 文件上方的一條提示
  const box = $('#note'), f = now(), p = box.firstElementChild, act = box.lastElementChild, btn = (t, fn) => { const b = el('button', '', t); b.onclick = fn; act.append(b); }; act.replaceChildren(); box.hidden = true;
  if (!f || editing) return;
  if (!shared) {
    const say2 = []; if (!me || !f.id) return;
    if (f.asks > 0) { say2.push(`有 ${f.asks} 個修改建議等你看。`); btn('看建議', () => openAsks(f)); }
    const u = f.up; if (u) {
      const k = u.ask, open = k?.state === 'open', from = '「' + u.name + '」';
      say2.push(!u.live ? `原本是${from}的分支。原文已經${u.own ? '刪除' : '停止分享'}，這份會繼續留著。`
        : `這是${from}的分支，` + (open ? k.same ? '修改已送出，等作者看過。' : '送出後你又改了。' : u.ahead ? '有修改還沒' + (u.own ? '合併回去。' : '送回去。') : k?.state === 'merged' ? '作者已經合併你的修改。' : u.behind ? '' : '內容和原文一樣。')
          + (u.behind ? '原文有更新。' : '') + (!u.edit && u.ahead ? '作者沒有開放提出修改。' : '') + (k && !open && k.reply ? '作者說：「' + k.reply + '」' : k?.state === 'closed' ? '上次送的沒有被採用。' : ''));
      if (u.live && u.behind) btn('拉最新', () => openSync(f, 'pull'));
      if (u.live && u.edit && u.ahead && !(open && k.same)) btn(u.own ? '合併回去' : open ? '再送一次' : '送回去', () => openSync(f, 'push'));
      if (open) btn('撤回', async () => { if (!confirm('撤回送出的修改嗎？分支會留著。')) return; try { await api('DELETE', '/' + f.id + '/push', {}); await fresh(f); note(); say('已撤回'); } catch (e) { say(e.message); } });
      if (u.id) btn('看原文', () => goto(u.id));
    }
    p.textContent = say2.join(''); box.hidden = !say2.length; return;
  }
  const a = A.asks[0]; if (!a || a.state === 'withdrawn') return;
  const said = a.reply ? '作者說：「' + a.reply + '」' : '';
  p.textContent = {open: '你的修改已送出，等作者看過。下面還是原本的內容。', merged: '你的修改已經合併了。' + said, closed: '這次的修改沒有被採用。' + said}[a.state]; box.hidden = false;
  if (a.state === 'closed' && a.text && askable()) btn('接著改', () => { A.again = a; $('#edit').onclick(); });
  if (a.state === 'open') btn('撤回', async () => { if (!confirm('撤回這次的修改嗎？')) return; try { Object.assign(A, await api('DELETE', '/' + shared + '/ask', {}, '/api/share')); render(); say('已撤回'); } catch (e) { say(e.message); } });
}
// ---- 修改建議：作者這一邊 ----
let Q = null; // {f, all, a, d}
async function openAsks(f, stay) {
  Visual.flush(); if (f.dirty && !f.hold) await push(f, false);
  try { Q = {f, all: (await api('GET', '/' + f.id + '/asks')).filter(a => !a.mine)}; } catch (e) { return say(e.message); }
  f.asks = Q.all.filter(a => a.state === 'open').length; list(); note();
  $('#asks').classList.remove('show'); $('#aview').classList.add('none'); alist(); if (!$('#asks').open) $('#asks').showModal();
  const one = Q.all.find(a => a.state === 'open'); if (one && (innerWidth > 760 || f.asks === 1 && !stay)) pickAsk(one);
}
function alist() {
  const box = $('#alist'); box.replaceChildren(); if (!Q.all.length) box.append(el('p', '', '還沒有人提出修改。'));
  for (const a of Q.all) { const b = el('button', a === Q.a ? 'on' : '', a.author); if (a.state === 'open') b.classList.add('named'); b.append(el('small', '', [{open: '等你看', merged: '已合併', closed: '沒有採用'}[a.state], when(a.at)].join('，'))); if (a.note) b.append(el('small', '', a.note)); b.onclick = () => { if (a.state !== 'merged') return pickAsk(a); $('#asks').close(); openLog(a.merged); }; box.append(b); }
}
async function pickAsk(a) {
  const q = Q; q.a = a; alist(); $('#asks').classList.add('show'); $('#aview').classList.remove('none'); $('#areply').value = a.reply; $('#ayes').disabled = $('#ano').disabled = true; $('#ano').hidden = a.state === 'closed'; $('#ayes').textContent = a.state === 'closed' ? '改成合併' : '合併';
  const i = $('#ainfo'); i.replaceChildren(el('b', '', a.author), ' ' + (a.state === 'closed' ? '的修改，' + when(a.at) + ' 沒有採用' : when(a.at)) + (a.note ? '：' + a.note : '')); $('#adoc').replaceChildren(el('p', 'wait', '讀取中'));
  try {
    const d = await api('GET', '/' + q.f.id + '/asks/' + a.id); if (Q !== q || q.a !== a) return; a.at = d.at;
    if (d.conflicts) i.append(el('br'), el('span', 'warn', '你後來也改到同一段，合併時會問你要留哪一邊。'));
    const box = $('#adoc'); box.replaceChildren(); box.scrollTop = 0; diff(box, d.before, d.text, '這些修改已經在文件裡了。'); $('#ayes').disabled = $('#ano').disabled = false;
  } catch (e) { if (e.status === 410) return $('#adoc').replaceChildren(el('p', 'wait', e.message)); say(e.message); openAsks(q.f, true); }
}
$('#aback').onclick = () => $('#asks').classList.remove('show');
async function endAsk(yes) {
  const {f, a} = Q, reply = $('#areply').value; $('#ayes').disabled = $('#ano').disabled = true;
  try {
    if (yes) {
      Visual.flush(); if (f.dirty) { f.hold = false; if (!await push(f, false)) { say('你自己的修改還沒存好，先不合併'); $('#ayes').disabled = $('#ano').disabled = false; return; } }
      for (let prefer; ;) { const r = await api('POST', '/' + f.id + '/asks/' + a.id, {at: a.at, prefer, reply}); if (!r.conflicts) break; prefer = await clash(r.parts, ['你', '對方'], '其他段落可以直接合併，只剩下面這裡你們兩個都改過。'); if (!prefer) { $('#ayes').disabled = $('#ano').disabled = false; return; } }
      await fresh(f); say('已合併，想反悔可以從「版本紀錄」還原');
    } else { await api('DELETE', '/' + f.id + '/asks/' + a.id, {reply}); say('沒有採用，內容留在紀錄裡，之後還能改成合併'); }
  } catch (e) { say(e.message); }
  await openAsks(f, true); if (!f.asks) $('#asks').close(); if (editing) mark();
}
$('#ayes').onclick = () => endAsk(true); $('#ano').onclick = () => endAsk(false);

// ---- 資料夾 ----
const same = n => folders.find(x => x.toLowerCase() === n.toLowerCase()), tidyName = t => t.split('/').map(x => x.trim()).filter(Boolean).join('/');
let fo = null; // 正在改的資料夾；空的是新增
function editFolder(g) {
  fo = g; $('#fobox h2').textContent = g ? '整理資料夾' : '新資料夾'; $('#foname').value = g; $('#fook').textContent = g ? '改名' : '建立'; $('#fodel').hidden = !g; $('#fobox').showModal(); $('#foname').select();
}
$('#bfolder').onclick = () => editFolder('');
$('#fono').onclick = () => $('#fobox').close();
$('#foname').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('#fook').click(); } };
$('#fook').onclick = async () => {
  const to = tidyName($('#foname').value), g = fo; if (!to) return say('先取個名稱'); if (to === g) return $('#fobox').close();
  try {
    folders = await api(g ? 'PUT' : 'POST', '', g ? {name: g, to} : {name: to}, '/api/folders'); $('#fobox').close();
    if (g) { for (const f of cloud) if (f.folder === g) f.folder = to; if (opened.delete(g)) opened.add(to); } else opened.add(to);
    label(); list(); save(); if (!g) say('已建立「' + to + '」，把文件拖進去就好');
  } catch (e) { say(e.message); }
};
$('#fodel').onclick = async () => {
  const g = fo, n = cloud.filter(f => f.folder === g).length; if (!confirm('刪除「' + g + '」這個資料夾嗎？' + (n ? '裡面的 ' + n + ' 份文件會移出來，不會被刪掉。' : ''))) return;
  try { folders = await api('DELETE', '', {name: g}, '/api/folders'); $('#fobox').close(); for (const f of cloud) if (f.folder === g) f.folder = ''; opened.delete(g); label(); list(); save(); say('資料夾刪掉了' + (n ? '，文件都還在' : '')); } catch (e) { say(e.message); }
};
async function moveTo(f, to) {
  const from = f.folder || ''; if (from === to) return $('#movebox').close();
  try { await api('PUT', '/' + f.id + '/folder', {folder: to}); f.folder = to; if (to) opened.add(to); $('#movebox').close(); label(); list(); save(); say(to ? '已移到「' + to + '」' : '已移出資料夾'); } catch (e) { say(e.message); }
}
$('#move').onclick = () => {
  const f = now(), box = $('#mlist'); more(false); box.replaceChildren(); $('#mnew').value = '';
  for (const g of [...folders, '']) { const b = el('button'), on = (f.folder || '') === g; b.append(icon(g ? 'folder' : 'copy'), el('span', '', g || '不放資料夾')); if (on) { b.setAttribute('aria-current', 'true'); b.append(el('small', '', '現在在這裡')); } b.onclick = () => moveTo(f, g); if (g || folders.length) box.append(b); }
  $('#movebox').showModal(); if (folders.length) box.querySelector('[aria-current]')?.focus(); else $('#mnew').focus();
};
$('#mnew').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('#mgo').click(); } };
$('#mgo').onclick = async () => {
  const to = tidyName($('#mnew').value), f = now(); if (!to) return say('先取個名稱');
  try { const old = same(to); if (!old) folders = await api('POST', '', {name: to}, '/api/folders'); await moveTo(f, old || to); } catch (e) { say(e.message); }
};

// ---- 分支 ----
async function goto(id) { // 打開我的文件裡的某一份；清單上還沒有就先重抓
  if (!cloud.some(f => f.id === id)) try { const old = cloud; folders = await api('GET', '', undefined, '/api/folders'); cloud = (await api('GET')).map(d => old.find(o => o.id === d.id) || {path: d.name, ...d}); for (const o of old) if (o.dirty && !cloud.includes(o)) cloud.unshift(o); } catch (e) { return say(e.message); }
  if (cloud.some(f => f.id === id)) await open('id:' + id); else say('找不到這份文件，可能已經刪除');
}
function openBranch() {
  const f = now(), base = f.path.split('/').pop().replace(/\.md$/i, ''); more(false);
  $('#brbox p').textContent = shared ? '會存一份到「我的文件」，只有你看得到，怎麼改都不會動到原文。' + (A.edit ? '改好可以送回去給作者看。' : '') : '從現在的內容分一份出來改，原本的不會動。改好再合併回去，不要了就刪掉。';
  let n = shared ? base : base + '（分支）'; for (let i = 2; cloud.some(x => x.path === n + '.md'); i++) n = base + '（分支 ' + i + '）';
  $('#brname').value = n + '.md'; $('#brbox').showModal();
}
$('#branch').onclick = openBranch;
$('#fork').onclick = () => { if (me) return openBranch(); try { sessionStorage.setItem(KEY + '-fork', shared); } catch {} login(); };
$('#brno').onclick = () => $('#brbox').close();
$('#brname').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('#brgo').click(); } };
$('#brgo').onclick = async () => {
  const f = now(), name = $('#brname').value.trim(); if (!name) return say('先取個檔名'); $('#brgo').disabled = true;
  try {
    if (shared) { const r = await api('POST', '/' + shared + '/branch', {name}, '/api/share'); going = true; location.href = '/?doc=' + r.id; return; }
    f.hold = false; if (f.dirty && !await push(f, false)) say('目前的修改還沒存好，等一下再開');
    else { const r = await api('POST', '/' + f.id + '/branches', {name}); $('#brbox').close(); f.saved = true; await goto(r.id); say('已開分支，按「編輯」開始改'); }
  } catch (e) { if (e.status === 401) { $('#brbox').close(); if (confirm('登入過期了，要重新登入嗎？')) $('#fork').onclick(); } else say(e.message); }
  finally { $('#brgo').disabled = false; }
};
// 拉最新／合併回去：先看會改到什麼，再決定
let Y = null; // {f, kind}
async function openSync(f, kind) {
  const u = f.up, y = Y = {f, kind}; $('#sygo').disabled = true; $('#synote').hidden = kind === 'pull' || u.own; $('#synote').value = u.ask?.state === 'open' ? u.ask.note : '';
  $('#sync h2').textContent = kind === 'pull' ? '拉最新' : u.own ? '合併回去' : '送回去'; $('#sygo').textContent = kind === 'pull' ? '拉進來' : u.own ? '合併' : '送出';
  $('#sytext').textContent = kind === 'pull' ? '「' + u.name + '」有更新，拉進來後你的分支會變成這樣：' : u.own ? '合併後，「' + u.name + '」會變成這樣：' : '作者會看到你的帳號名稱和下面的修改，決定要不要合併，沒採用也會留下紀錄：';
  $('#sydoc').replaceChildren(el('p', 'wait', '讀取中')); $('#sync').showModal();
  try {
    const d = await api('GET', '/' + f.id + '/' + kind); if (Y !== y) return;
    if (d.conflicts) $('#sytext').append(el('span', 'warn', '兩邊都改到同一段，等一下會問你要留哪一邊。下面是' + (kind === 'pull' ? '原文' : '分支') + '改的地方。'));
    const box = $('#sydoc'); box.replaceChildren(); box.scrollTop = 0; diff(box, d.before, d.text, '這些修改兩邊都有了，內容不會變。'); $('#sygo').disabled = false;
  } catch (e) { say(e.message); $('#sync').close(); fresh(f).then(note, () => {}); }
}
$('#sygo').onclick = async () => {
  const {f, kind} = Y, u = f.up, pull = kind === 'pull', up = u.id && cloud.find(x => x.id === u.id); $('#sygo').disabled = true;
  try {
    if (up?.dirty) { up.hold = false; if (!await push(up, false)) throw Error('原文還有沒存好的修改，先不合併'); }
    let r, prefer; for (;;) {
      r = await api('POST', '/' + f.id + '/' + kind, {rev: f.rev, prefer, note: $('#synote').value}); if (!r.conflicts) break;
      prefer = await clash(r.parts, pull ? ['分支', '原文'] : ['原文', '分支'], '其他段落可以直接合併，只剩下面這裡兩邊都改過。'); if (!prefer) { $('#sygo').disabled = false; return; }
    }
    await fresh(f);
    if (r.id) { await goto(r.id); $('#sync').close(); say('已合併，想反悔可以從「版本紀錄」還原'); } else { note(); list(); $('#sync').close(); say(pull ? '已經拉進來了' : '已送出，等作者看過'); }
  } catch (e) { say(e.message); $('#sync').close(); fresh(f).then(note, () => {}); }
};

// ---- 最近刪除 ----
$('#btrash').onclick = async () => { nav(false); if (await tdraw()) $('#trash').showModal(); };
async function tdraw() {
  let all; try { all = await api('GET', '', undefined, '/api/trash'); } catch (e) { say(e.message); return false; }
  const box = $('#tlist'); box.replaceChildren(el('p', '', all.length ? '救回來會回到「我的文件」。永久刪除會連所有版本一起清掉，救不回來。' : '這裡是空的。刪掉的文件會先放在這裡。'));
  for (const d of all) {
    const row = el('div', 'trow'), a = el('button', '', '救回來'), b = el('button', 'bad', '永久刪除'); row.append(el('span', '', d.name), a, b); box.append(row);
    a.onclick = async () => { try { const r = await api('POST', '/' + d.id, {}, '/api/trash'); cloud.unshift({path: r.name, ...r}); list(); if (r.folder && !folders.includes(r.folder)) folders.push(r.folder); list(); say('已救回「' + r.name + '」' + (r.folder ? '，在「' + r.folder + '」裡' : '')); tdraw(); } catch (e) { say(e.message); } };
    b.onclick = async () => { if (b.textContent === '永久刪除') { b.textContent = '確定刪除'; setTimeout(() => { b.textContent = '永久刪除'; }, 4000); return; } try { await api('DELETE', '/' + d.id, {}, '/api/trash'); say('已永久刪除'); tdraw(); } catch (e) { say(e.message); } };
  }
  return true;
}
const more = on => { $('#extra').classList.toggle('on', on); $('#more').setAttribute('aria-expanded', !!on); };
$('#more').onclick = e => { e.stopPropagation(); more(!$('#extra').classList.contains('on')); }; addEventListener('click', e => { if (!e.target.closest('#small,#big')) more(false); });

$('#copy').onclick = () => (Visual.flush(), copy(now().text));
// 只打包不壓縮的 zip（圖片本來就壓過了）
const CRC = Uint32Array.from({length: 256}, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n; });
function zip(items) { // [[路徑, Uint8Array]]
  const out = [], dir = [], d = new Date(), time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, day = d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate(); let at = 0, size = 0;
  const row = l => { const b = new Uint8Array(l.reduce((n, [w]) => n + w, 0)), v = new DataView(b.buffer); let p = 0; for (const [w, x] of l) { w === 2 ? v.setUint16(p, x, true) : v.setUint32(p, x, true); p += w; } return b; };
  for (const [path, data] of items) {
    const name = new TextEncoder().encode(path); let c = -1; for (const x of data) c = CRC[(c ^ x) & 255] ^ c >>> 8; c = ~c >>> 0;
    const same = [[2, 20], [2, 0x800], [2, 0], [2, time], [2, day], [4, c], [4, data.length], [4, data.length], [2, name.length], [2, 0]]; // 0x800：檔名是 UTF-8
    out.push(row([[4, 0x04034b50], ...same]), name, data); const e = row([[4, 0x02014b50], [2, 20], ...same, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]]); dir.push(e, name); at += 30 + name.length + data.length; size += e.length + name.length;
  }
  return new Blob([...out, ...dir, row([[4, 0x06054b50], [2, 0], [2, 0], [2, items.length], [2, items.length], [4, size], [4, at], [2, 0]])], {type: 'application/zip'});
}
$('#down').onclick = async () => {
  more(false); const f = now(), text = f.text, last = f.path.split('/').pop(), name = /\.\w+$/.test(last) ? last : (last || '未命名') + '.md', REF = /(^|[^\w./-])\/(img\/[0-9a-f]{24}\.(?:png|jpg|webp|gif))/g, got = []; let miss = 0;
  const refs = [...new Set([...text.matchAll(REF)].map(m => m[2]))]; if (refs.length) say('正在打包圖片…', 60000);
  await Promise.all(refs.map(async p => { try { const r = await fetch(picUrl('/' + p)); if (!r.ok) throw 0; got.push([p, new Uint8Array(await r.arrayBuffer())]); } catch { miss++; } }));
  const save = (blob, n) => { const a = el('a'), u = URL.createObjectURL(blob); a.href = u; a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
  if (!got.length) { save(new Blob([text], {type: 'text/markdown;charset=utf-8'}), name); return say(miss ? '已下載文件，但圖片拿不到' : '已下載「' + name + '」'); }
  save(zip([[name, new TextEncoder().encode(text.replace(REF, '$1$2'))], ...got.sort()]), base(f) + '.zip'); say(`已下載「${base(f)}.zip」，裡面有文件和 ${got.length} 張圖片` + (miss ? `，另外 ${miss} 張拿不到` : '')); // 圖片放在旁邊的 img 資料夾，別的程式打開也看得到
};
// ---- 存成 PDF：交給瀏覽器列印，文字才選得到、公式才清楚 ----
let printed = 0;
addEventListener('beforeprint', () => { // 按 Ctrl+P 也會到這裡
  printed = Date.now(); const W = 43, em = parseFloat(getComputedStyle(art).fontSize); // 紙上一行大約 43 個字寬
  for (const d of art.querySelectorAll('details:not(.fm)')) d.open = true;
  const fit = (x, w) => w > W * em ? x.style.setProperty('--fit', Math.max(.45, W * em / w).toFixed(3)) : x.style.removeProperty('--fit');
  for (const m of art.querySelectorAll('div.math,.math[data-big]')) { const r = [...m.querySelectorAll('.katex-html>.katex-base')].map(b => b.getBoundingClientRect()); if (!r.length) continue; const w = Math.max(...r.map(b => b.right)) - Math.min(...r.map(b => b.left)), long = r.length > 1 && w > W * em * 1.4; m.classList.toggle('wrap', long); fit(m, long ? Math.max(...r.map(b => b.width)) : w); } // 稍微太寬就縮小，寬很多就折行
  for (const t of art.querySelectorAll('table')) { const [min, max] = ['fit', 'fit full'].map(c => { t.classList.add(...c.split(' ')); const w = t.offsetWidth; t.classList.remove('fit', 'full'); return w; }); fit(t, max * .75 < W * em || max < min * 1.2 ? max : min); } // 縮一點就不用折行的，寧可縮
});
$('#pdf').onclick = async () => {
  more(false); if (raw) { raw = false; render(); }
  await Promise.race([Promise.all([document.fonts?.ready, ...[...art.querySelectorAll('img')].filter(i => !i.complete).map(i => i.decode().catch(() => {}))]), new Promise(r => setTimeout(r, 2500))]); // 圖片還沒好就等一下，最多 2.5 秒
  const t = Date.now(); try { print(); } catch {}
  setTimeout(() => { if (printed < t) say('這個瀏覽器不能存 PDF，請改用 Safari 或 Chrome 打開這一頁'); }, 1200);
};
const size = (d, set) => { fs = Math.min(26, Math.max(13, (set || fs) + d)); document.documentElement.style.setProperty('--fs', fs + 'px'); try { localStorage.setItem(KEY + '-fs', fs); } catch {} };
$('#small').onclick = () => size(-1); $('#big').onclick = () => size(1);

async function start() {
  const k = /^\/s\/([\w-]{24})$/.exec(location.pathname);
  if (k) { // 別人分享的文件：只看，不碰這個分頁原本的東西
    shared = k[1]; document.body.classList.add('shared'); try { size(0, +localStorage.getItem(KEY + '-fs') || 17); } catch {}
    try { const d = await api('GET', '/' + shared, undefined, '/api/share'); files = [{key: 'share', path: d.name, text: d.text}]; cur = 'share'; Object.assign(A, {edit: d.edit, seq: d.seq, text: d.text});
      try { me = (await (await fetch('/api/me')).json()).user; if (me) Object.assign(A, await api('GET', '/' + shared + '/ask', undefined, '/api/share')); } catch {}
      let w; try { w = JSON.parse(sessionStorage.getItem(ASK())); } catch {}
      if (w && me && askable() && (!w.who || w.who === me)) { startAsk(); if (w.text != null) Object.assign(files[0], {text: w.text, seq: w.seq, dirty: true}); editing = true; } // 登入回來，接著改
      render(); $('#path').append(el('small', '', when(d.updated) + ' 更新'));
      let fork; try { fork = sessionStorage.getItem(KEY + '-fork'); sessionStorage.removeItem(KEY + '-fork'); } catch {} if (fork === shared && me) A.own ? say('這是你自己的文件') : openBranch(); }
    catch (e) { render(); $('#start').replaceChildren(el('h2', '', e.status === 404 ? '這個連結打不開了' : '現在打不開'), el('p', '', e.status === 404 ? '可能已經收回或過期，請向分享的人要新的連結。' : e.message)); }
    return;
  }
  const want = /^[\w-]{16}$/.exec(new URLSearchParams(location.search).get('doc') || '')?.[0]; // 通知信的連結：直接打開那一份
  let s; try { s = JSON.parse(sessionStorage.getItem(KEY)); } catch {}
  try { fs = Math.min(26, Math.max(13, +localStorage.getItem(KEY + '-fs') || 17)); } catch {}
  document.documentElement.style.setProperty('--fs', fs + 'px');
  if (s) { files = s.files; cloud = s.drafts; opened = new Set(s.opened); owner = s.owner; cur = s.cur; mode = s.mode || 'visual'; }
  render();
  try {
    const r = await fetch('/api/me'); if (!r.ok) throw Error('登入服務暫時連不上，還是可以貼上來看');
    me = (await r.json()).user; if (want && me) history.replaceState(null, '', '/');
    if (want && !me) { save(); going = true; location.href = 'https://sso.onlte.com/?redirect=' + encodeURIComponent(location.origin + '/?doc=' + want); return; }
    if (me) {
      if (owner !== me) { cloud = []; opened.clear(); } // 換人登入：不顯示上一位的草稿
      owner = me;
      const old = cloud, [docs, dirs] = await Promise.all([api('GET'), api('GET', '', undefined, '/api/folders')]); folders = dirs;
      cloud = docs.map(d => old.find(o => o.id === d.id) || {path: d.name, ...d});
      for (const o of old) if (!cloud.some(c => c.id === o.id)) cloud.unshift(o);
      // 還沒開始做別的事，才回到剛剛那一份
      if (want) { const f = cloud.find(x => x.id === want); if (f) { await open(keyOf(f)); if (f.asks > 0) openAsks(f); } else say('找不到這份文件，可能已經刪除'); }
      else if (s?.cur && (cur === s.cur || !cur && !$('#text').value)) {
        if (cloud.some(f => keyOf(f) === s.cur && f.text == null)) await open(s.cur); else cur = s.cur;
        editing = !!s.editing && !!now();
      }
    }
  } catch (e) { say(e.message); }
  $('#login').hidden = !!me; render(); save(); seekFar();
}
const I = {folder: 'M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z', folderopen: 'M3 17V7a2 2 0 012-2h4l2 2h6a2 2 0 012 2v1M3 17l2.5-7H22l-2.500 7.500a2 2 0 01-1.900 1.500H5a2 2 0 01-2-2z', branch: 'M6 7v10M6 7a2 2 0 100-4 2 2 0 000 4zM6 21a2 2 0 100-4 2 2 0 000 4zM18 9a2 2 0 100-4 2 2 0 000 4zM18 9c0 4-3 5-7 6-3 .7-5 1-5 2', menu: 'M4 6h16M4 12h16M4 18h16', plus: 'M12 5v14M5 12h14', src: 'M8 7l-5 5 5 5M16 7l5 5-5 5', down: 'M12 4v11m0 0l-4.500-4.500M12 15l4.500-4.500M5 20h14', pdf: 'M7 9V3h10v6M7 18H5a2 2 0 01-2-2v-5a2 2 0 012-2h14a2 2 0 012 2v5a2 2 0 01-2 2h-2M7 14h10v7H7z', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3', redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3',
  link: 'M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1', ul: 'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01', ol: 'M10 6h11M10 12h11M10 18h11M4 4v4M3 8h2M3 14c0-2 3-2 3 0 0 1-3 2-3 4h3', task: 'M12 7h9M12 17h9M3 7l2 2 4-4M3 17l2 2 4-4',
  quote: 'M9 6H4v6h5V6zm0 6c0 3-1 5-4 6M20 6h-5v6h5V6zm0 6c0 3-1 5-4 6', pre: 'M4 4h16v16H4zM9 10l-2 2 2 2M15 10l2 2-2 2', table: 'M3 5h18v14H3zM3 10h18M3 15h18M10 5v14', image: 'M3 5h18v14H3zM3 16l5-5 5 5 3-3 5 5M15 9h.01', hr: 'M3 12h18', math: 'M18 5H6l7 7-7 7h12', share: 'M12 15V3M8 7l4-4 4 4M5 12v8h14v-8', log: 'M12 7v5l4 2M3 12a9 9 0 109-9 9 9 0 00-8 5M3 4v5h5', more: 'M5 12h.01M12 12h.01M19 12h.01', grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6'};
function icon(k) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', I[k]); s.append(p); return s; }
for (const b of document.querySelectorAll('[data-i]')) b.prepend(icon(b.dataset.i));
start();
}
