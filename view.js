function createQuickInsertView(root, request, insertPhrase, site) {
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = chrome.runtime.getURL('panel.css') + '?v=' + chrome.runtime.getManifest().version;

  const ui = document.createElement('div');
  ui.id = 'quick-insert';
  ui.hidden = true;
  ui.innerHTML = `
    <style>[hidden]{display:none!important}</style>
    <button id="launcher" type="button" aria-controls="panel" aria-expanded="false"
      aria-label="常用语" title="点击打开常用语，拖动可调整位置">
      <img class="launcher-icon" src="${chrome.runtime.getURL('icons/icon-48.png')}" alt="" draggable="false">
    </button>
    <section id="panel" aria-label="常用语面板" hidden>
      <div class="resize-edge resize-top" data-resize="y" aria-hidden="true"></div>
      <div class="resize-edge resize-left" data-resize="x" aria-hidden="true"></div>
      <div class="resize-edge resize-corner" data-resize="xy" aria-hidden="true"></div>
      <header><strong>常用语</strong><span class="spacer"></span>
        <button id="settings" class="icon" type="button" title="设置" aria-label="设置" aria-pressed="false">⚙</button>
        <button id="close" class="icon" type="button" title="收起" aria-label="收起">×</button>
      </header>
      <div id="status" role="status" hidden></div>
      <div id="library">
        <div class="toolbar"><input id="search" type="search" aria-label="搜索常用语" placeholder="搜索常用语">
          <button id="add" class="primary" type="button">＋ 新增</button>
        </div>
        <div id="insert-mode" role="group" aria-label="插入位置">
          <button type="button" data-mode="default" aria-pressed="true">默认</button>
          <button type="button" data-mode="cursor" aria-pressed="false">光标处</button>
          <button type="button" data-mode="start" aria-pressed="false">开头</button>
          <button type="button" data-mode="end" aria-pressed="false">结尾</button>
        </div>
        <ul id="list" aria-label="常用语列表"></ul>
      </div>
      <div id="preferences" hidden>
        <section class="preference-group" aria-labelledby="pref-workflow">
          <h3 id="pref-workflow">常用操作</h3>
          <label>打开时优先显示 <select id="opening-section">
            <option value="both">两块都显示</option><option value="common">常用语</option>
            <option value="stash">跨站复制</option>
          </select></label>
        </section>
        <section class="preference-group" aria-labelledby="pref-appearance">
          <h3 id="pref-appearance">外观与布局</h3>
          <label for="theme">界面主题 <select id="theme"><option value="dark">深色</option><option value="light">浅色</option></select></label>
          <label>整体配色 <select data-appearance="all" data-property="color"></select></label>
          <label>跨站复制列表高度 <select data-appearance="stash" data-property="height"></select></label>
          <label>常用语列表高度 <select data-appearance="common" data-property="height"></select></label>
          <details><summary>分别设置配色</summary>
            <label>跨站复制配色 <select data-appearance="stash" data-property="color"></select></label>
            <label>常用语配色 <select data-appearance="common" data-property="color"></select></label>
          </details>
          <button id="reset-layout" type="button">恢复默认布局</button>
          <p id="preferences-status" role="status" hidden></p>
        </section>
        <section id="backup-tools" class="preference-group" aria-labelledby="pref-backup">
          <h3 id="pref-backup">数据与备份</h3>
          <div class="toolbar">
            <button id="backup-download" type="button">导出常用语备份</button>
            <button id="backup-open" type="button">导入常用语备份</button>
            <input id="backup-file" type="file" accept=".json,application/json" hidden>
          </div>
          <p>JSON 备份不包含 MD 卡片原件。</p>
          <p id="backup-status" role="status" hidden></p>
        </section>
        <section class="preference-group" aria-labelledby="pref-help">
          <h3 id="pref-help">使用帮助</h3>
          <p>ChatRelay（对话接力）让 Gemini、ChatGPT 和豆包共用常用语、MD 卡片和跨站暂存。插入内容只进入草稿，由你手动发送。</p>
          <p>跨站复制时，点「选择要复制的消息」，再点一条用户消息。到目标对话勾选文字、图片或文件，点「添加到当前对话框」。</p>
          <p>点「新增」保存常用语，选择光标处、开头或结尾，再点卡片插入。修改历史消息时，常用语会插到正在修改的框里。</p>
          <p>把 .md 文件拖进面板即可保存为卡片，点卡片可添加附件，菜单里可更新文件。网页读不到 MD 原件时，会自动补齐并勾选匹配的本地卡片。</p>
          <p>「清空已复制内容」清除暂存，「清空输入框和附件」清除网页草稿。拖分隔线调整上下区域，拖面板边缘调整大小，拖悬浮按钮移动位置。</p>
          <p>每次最多暂存 50 MB 附件，上传仍受目标网站限制。标有「网页预览版本」的图片来自网页预览。</p>
          <p>版本 <span id="version"></span></p>
        </section>
      </div>
      <dialog id="backup-dialog" aria-labelledby="backup-title">
        <strong id="backup-title">确认导入备份</strong>
        <p><label>重复记录
          <select id="backup-policy"><option value="skip">跳过重复项</option><option value="overwrite">覆盖重复项</option></select>
        </label></p>
        <p><label><input type="checkbox" id="backup-theme"> <span id="backup-theme-label"></span></label></p>
        <p id="backup-counts" aria-live="polite"></p>
        <ul id="backup-list" aria-label="导入记录预览"></ul>
        <p id="backup-error" role="status" hidden></p>
        <footer><button id="backup-cancel" type="button" autofocus>取消导入</button>
          <button id="backup-confirm" class="primary" type="button">确认导入</button></footer>
      </dialog>
      <dialog id="editor" aria-labelledby="editor-title">
        <form id="phrase-form">
          <strong id="editor-title"></strong>
          <label>正文<textarea id="body" rows="5" required autofocus></textarea></label>
          <label>默认插入位置<select id="phrase-mode">
            <option value="cursor">光标处</option><option value="start">开头</option><option value="end">结尾</option>
          </select></label>
          <div id="edit-error" role="status" hidden></div>
          <footer><button type="button" id="cancel-edit">取消</button>
            <button class="primary" type="submit">保存</button></footer>
        </form>
      </dialog>
      <dialog id="md-rename" aria-labelledby="md-rename-title">
        <form id="md-rename-form">
          <strong id="md-rename-title">修改附件文件名</strong>
          <label>文件名<input id="md-name" type="text" maxlength="243" required autofocus></label>
          <div id="md-rename-error" role="status" hidden></div>
          <footer><button id="md-rename-cancel" type="button">取消</button>
            <button class="primary" type="submit">保存</button></footer>
        </form>
      </dialog>
      <dialog id="confirmation" aria-labelledby="confirm-title">
        <strong id="confirm-title">删除常用语</strong>
        <p id="confirm-text"></p>
        <footer><button id="cancel-delete" type="button" autofocus>取消</button>
          <button id="delete" class="danger" type="button">确认删除</button></footer>
      </dialog>
    </section>`;

  root.append(stylesheet, ui);
  const find = id => root.getElementById(id);
  const launcher = find('launcher');
  const panel = find('panel');
  const search = find('search');
  const list = find('list');
  const editor = find('editor');
  const confirmation = find('confirmation');
  const phraseMode = find('phrase-mode');
  const bodyInput = find('body');
  const status = find('status');
  const theme = find('theme');
  const appearanceInputs = [...root.querySelectorAll('[data-appearance]')];
  for (const input of appearanceInputs) {
    const color = input.dataset.property === 'color';
    const options = color
      ? [['default','默认'],['blue','深海蓝'],['green','松林绿'],['violet','暮云紫'],['rose','玫瑰红'],['amber','琥珀棕']]
      : [[0,'自适应'],[96,'紧凑'],[144,'适中'],[192,'宽松'],[240,'较高']];
    for (const [value,label] of options) input.add(new Option(label,String(value)));
    input.onchange = () => void save('panelAppearance', {panelAppearance:{
      target:input.dataset.appearance, [input.dataset.property]: color ? input.value : Number(input.value)
    }});
  }
  let state = { phrases: [], theme: 'dark', position: null };
  const labels = { cursor: '光标处', start: '开头', end: '结尾' };
  const modeButtons = [...find('insert-mode').querySelectorAll('button')];
  const queuedWrites = [];
  const expandedCards = new Set();
  let requestedMode;
  let pendingSize;
  let listKey;
  const stopReorder = bindCardReorder(list, (id, targetId, after) =>
    void save('move', { id, targetId, after }));
  bindPanelResize(panel, size => layout(undefined, size), size => {
    pendingSize = size;
    layout();
    void save('panelSize', { panelSize: size }, () => {
      if (pendingSize === size) pendingSize = undefined;
    }, status, () => {
      if (pendingSize === size) pendingSize = undefined;
    });
  });
  bindBackupView(root, request);
  let ready = false;
  let busy = false;
  let refreshPending = false;
  let editingId;
  let deletingId;
  let drag;
  let pendingPosition;
  let ignoreClickUntil = 0;
  find('version').textContent = chrome.runtime.getManifest().version;

  let deletingFile = false;
  let renamingFile;
  let attaching = false;
  const chooseMarkdownUpdate = bindMarkdownDrops(panel, request, save, showStatus, () => {
    search.value = '';
    setSettingsOpen(false);
  });

  let statusTimer;
  let splitDrag;
  const splitHeight = height => Math.max(46, Math.min(Math.floor(panel.clientHeight - 145), Math.round(height)));
  const paintSplit = height => panel.style.setProperty('--stash-split', height ? height + 'px' : '');
  const saveSplit = height => void save('panelAppearance', {panelAppearance: {target:'stash', split:height}});
  panel.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.target.matches('.stash-divider')) return;
    const stash = panel.querySelector('.message-stash');
    if (!stash.open) return;
    splitDrag = {id:event.pointerId, start:event.clientY, height:stash.offsetHeight};
    event.target.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  panel.addEventListener('pointermove', event => {
    if (splitDrag?.id !== event.pointerId) return;
    paintSplit(splitHeight(splitDrag.height + event.clientY - splitDrag.start));
  });
  panel.addEventListener('pointerup', event => {
    if (splitDrag?.id !== event.pointerId) return;
    const {height,start} = splitDrag;
    splitDrag = undefined;
    if (event.clientY === start) return;
    const next = splitHeight(height + event.clientY - start);
    paintSplit(next);
    saveSplit(next);
  });
  panel.addEventListener('lostpointercapture', event => {
    if (splitDrag?.id !== event.pointerId) return;
    splitDrag = undefined;
    paintSplit(state.panelAppearance?.stash?.split);
  });
  panel.addEventListener('keydown', event => {
    if (!event.target.matches('.stash-divider') || !['ArrowUp','ArrowDown','Home'].includes(event.key)) return;
    const stash = panel.querySelector('.message-stash');
    if (!stash.open) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : splitHeight(stash.offsetHeight + (event.key === 'ArrowUp' ? -12 : 12));
    paintSplit(next);
    saveSplit(next);
  });

  function showStatus(message, element = status) {
    element.textContent = message;
    element.hidden = !message;
    if (element === status) {
      clearTimeout(statusTimer);
      if (message) statusTimer = setTimeout(() => { status.hidden = true; }, 5500);
    }
  }

  function layout(position = drag?.position ?? pendingPosition ?? state.position, size = pendingSize ?? state.panelSize) {
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    const maxX = Math.max(0, width - 60);
    const maxY = Math.max(0, height - 60);
    const x = Math.max(8, position ? Math.round(8 + position.x * maxX) : width - 60);
    const y = Math.max(8, position ? Math.round(8 + position.y * maxY) : height - 88);
    ui.style.setProperty('--x', Math.max(8, x) + 'px');
    ui.style.setProperty('--y', Math.max(8, y) + 'px');
    const margin = 8;
    const defaultWidth = 360;
    const defaultHeight = Math.round(height * .65);
    const fullWidth = Math.max(1, width - 2 * margin);
    // Prefer the launcher edge; give the panel enough room when the launcher was moved left.
    const right = Math.min(width - margin, Math.max(x + 44, margin + Math.min(fullWidth, defaultWidth)));
    const above = y - 10 - margin;
    const below = height - margin - (y + 54);
    const opensUp = above >= below;
    const bottom = opensUp ? y - 10 : height - margin;
    const maxWidth = Math.max(1, right - margin);
    const maxHeight = Math.max(1, Math.min(Math.floor(height * .85), opensUp ? above : below));
    const clamp = (value, min, max) => Math.max(Math.min(min, max), Math.min(value, max));
    const panelWidth = clamp(size?.width ?? defaultWidth, 280, maxWidth);
    const panelHeight = clamp(size?.height ?? defaultHeight, 220, maxHeight);
    panel.style.right = width - right + 'px';
    panel.style.bottom = height - bottom + 'px';
    panel.style.width = panelWidth + 'px';
    panel.style.height = panelHeight + 'px';
    return { width: panelWidth, height: panelHeight };
  }

  function action(label, title, handler, disabled = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.title = title;
    button.setAttribute('aria-label', title);
    button.disabled = disabled;
    button.addEventListener('click', handler);
    return button;
  }

  function paintMode() {
    const mode = requestedMode?.mode ?? state.globalMode ?? 'default';
    for (const button of modeButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    }
  }

  function insertText(row, defaultMode, expectedHistoryEditor) {
    const mode = requestedMode?.mode ?? state.globalMode ?? 'default';
    try {
      showStatus(insertPhrase(row.body, mode === 'default' ? defaultMode : mode, false, expectedHistoryEditor));
    } catch {
      showStatus(`插入操作遇到异常。请检查 ${site} 草稿，再点击输入框定位光标。`);
    }
  }

  const phraseActions = new WeakMap();
  const cardControl = '.drag-handle, .card-menu, .position-picker, button:not(.phrase-preview)';
  if (site === '豆包') {
    let pressed;
    function phraseCard(event) {
      if (!event.composedPath().includes(root.host)) return null;
      const target = event.composedPath()[0];
      if (!(target instanceof Element) || target.closest(cardControl)) return null;
      const card = target.closest('.phrase-card');
      return phraseActions.has(card) ? card : null;
    }
    window.addEventListener('pointerdown', event => {
      pressed = undefined;
      const card = event.button === 0 && phraseCard(event);
      if (!card) return;
      pressed = {card, editor:insertPhrase.captureHistoryEditor(), route:location.href};
      // Keep focus in the history editor and keep the site's outside-click handlers away from the card.
      event.preventDefault();
      event.stopImmediatePropagation();
    },true);
    for (const type of ['mousedown','pointerup','mouseup']) {
      window.addEventListener(type,event => {
        if (event.button === 0 && phraseCard(event)) event.stopImmediatePropagation();
      },true);
    }
    window.addEventListener('pointercancel', () => { pressed = undefined; },true);
    window.addEventListener('click', event => {
      const card = phraseCard(event);
      if (!card) return;
      event.stopImmediatePropagation();
      const click = event.detail && pressed?.card === card ? pressed : undefined;
      pressed = undefined;
      if (click && click.route !== location.href) return;
      phraseActions.get(card)(click?.editor);
    },true);
  }

  function updateExpandButtons() {
    for (const card of list.querySelectorAll('.phrase-card:not(.md-card)')) {
      const preview = card.querySelector('.phrase-preview');
      if (!preview.clientWidth) continue;
      const toggle = card.querySelector('.phrase-expand');
      toggle.hidden = !card.hasAttribute('data-expanded') &&
        !/[\r\n]/.test(preview.textContent) && preview.scrollWidth <= preview.clientWidth;
    }
  }

  new ResizeObserver(updateExpandButtons).observe(list);

  function render() {
    ui.dataset.theme = state.theme;
    theme.value = state.theme;
    find('opening-section').value = state.openingSection ?? 'both';
    const appearance = state.panelAppearance ?? {};
    if (!splitDrag) paintSplit(appearance.stash?.split);
    const surfaces = {all:'.shared-settings',stash:'.message-stash',common:'.common-section'};
    for (const [key, selector] of Object.entries(surfaces)) {
      const element = root.querySelector(selector);
      if (!element) continue;
      element.dataset.scheme = appearance[key]?.color ?? 'default';
      const height = appearance[key]?.height;
      element.style.setProperty('--section-list-height', height ? height + 'px' : '');
    }
    for (const input of appearanceInputs) {
      const {appearance:target,property} = input.dataset;
      input.value = String(appearance[target]?.[property] ?? (property === 'height' ? 0 : 'default'));
    }
    find('add').disabled = !ready;
    layout();
    paintMode();
    const keyword = search.value.trim().toLocaleLowerCase();
    const key = JSON.stringify([ready, keyword, state.phrases, state.files, state.cardOrder]);
    if (key === listKey) return;
    listKey = key;
    const scrollTop = list.scrollTop;
    stopReorder();
    const entries = new Map([...state.phrases, ...(state.files ?? [])].map(row => [row.id,row]));
    const sorted = (state.cardOrder ?? [...entries.keys()]).map(id => entries.get(id)).filter(Boolean);
    list.replaceChildren();
    const ids = new Set(state.phrases.map(row => row.id));
    for (const id of expandedCards) if (!ids.has(id)) expandedCards.delete(id);
    for (const row of sorted) {
      const file = typeof row.name === 'string' && typeof row.body !== 'string';
      if (!(file ? row.name : row.body).toLocaleLowerCase().includes(keyword)) continue;
      const item = document.createElement('li');
      item.className = file ? 'phrase-card md-card' : 'phrase-card';
      item.dataset.id = row.id;
      item.dataset.color = row.color ?? 'default';
      const bar = document.createElement('div');
      bar.className = 'card-bar';

      const grip = document.createElement('span');
      grip.className = 'drag-handle';
      grip.title = '拖动排序';
      grip.innerHTML = '<svg viewBox="0 0 16 20" width="16" height="20" aria-hidden="true" fill="currentColor"><circle cx="5" cy="5" r="1.4"/><circle cx="11" cy="5" r="1.4"/><circle cx="5" cy="10" r="1.4"/><circle cx="11" cy="10" r="1.4"/><circle cx="5" cy="15" r="1.4"/><circle cx="11" cy="15" r="1.4"/></svg>';
      const picker = document.createElement(file ? 'span' : 'select');
      if (file) {
        picker.className = 'md-label';
        picker.textContent = 'MD 附件';
      } else {
      picker.className = 'position-picker';
      picker.title = '修改这条常用语的默认插入位置';
      picker.setAttribute('aria-label', picker.title);
      for (const [value, label] of Object.entries(labels)) picker.add(new Option(label, value));
      picker.value = row.insertMode ?? 'cursor';
      picker.onchange = () => {
        void save('phraseMode', { id: row.id, insertMode: picker.value }, undefined, status, () => {
          picker.value = state.phrases.find(phrase => phrase.id === row.id)?.insertMode ?? 'cursor';
        });
      };
      }
      const spacer = document.createElement('span');
      spacer.className = 'spacer';

      const palette = document.createElement('details');
      palette.className = 'card-menu card-palette';
      const paletteSummary = document.createElement('summary');
      paletteSummary.title = '卡片颜色';
      paletteSummary.setAttribute('aria-label', '卡片颜色');
      paletteSummary.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18h1.4a1.5 1.5 0 0 0 1.2-2.4 1.5 1.5 0 0 1 1.2-2.4h1A4.2 4.2 0 0 0 21 12 9 9 0 0 0 12 3Z"/><circle cx="7.5" cy="11" r=".6"/><circle cx="10" cy="7.5" r=".6"/><circle cx="14" cy="7.5" r=".6"/><circle cx="17" cy="10" r=".6"/></svg>';
      const paletteActions = document.createElement('div');
      paletteActions.className = 'actions menu-actions palette-actions';
      paletteActions.setAttribute('role', 'group');
      paletteActions.setAttribute('aria-label', '卡片颜色');
      for (const [color, label] of Object.entries(CARD_COLORS)) {
        if (color === 'brown' && row.color !== 'brown') continue;
        const swatch = action('', label, () => {
          palette.open = false;
          if (color !== item.dataset.color) void save('color', { id: row.id, color });
        });
        swatch.dataset.color = color;
        swatch.setAttribute('aria-pressed', String(color === item.dataset.color));
        paletteActions.append(swatch);
      }
      palette.append(paletteSummary, paletteActions);

      const menu = document.createElement('details');
      menu.className = 'card-menu';
      const summary = document.createElement('summary');
      summary.textContent = '⋯';
      summary.title = '更多操作';
      summary.setAttribute('aria-label', '更多操作');
      const menuActions = document.createElement('div');
      menuActions.className = 'actions menu-actions';
      if (file) menuActions.append(action('更新文件', '更新文件', () => {
        menu.open = false;
        chooseMarkdownUpdate(row.id);
      }));
      menuActions.append(
        action(file ? '改名' : '编辑', file ? '改名' : '编辑', () => {
          menu.open = false;
          if (!file) {
            openEditor(row);
            return;
          }
          renamingFile = row.id;
          find('md-name').value = row.name;
          showStatus('', find('md-rename-error'));
          find('md-rename').showModal();
        }),
        action('删除', '删除', () => {
          menu.open = false;
          deletingId = row.id;
          deletingFile = file;
          find('confirm-title').textContent = file ? '删除文件副本' : '删除常用语';
          find('confirm-text').textContent = file ? row.name : row.body;
          confirmation.showModal();
        })
      );
      menu.append(summary, menuActions);
      for (const [popup, trigger, content] of [[menu, summary, menuActions], [palette, paletteSummary, paletteActions]]) {
        popup.addEventListener('toggle', () => {
          if (!popup.open) return;
          popup.classList.remove('menu-up');
          const bounds = list.getBoundingClientRect();
          const rect = content.getBoundingClientRect();
          if (rect.bottom > bounds.bottom && trigger.getBoundingClientRect().top - rect.height >= bounds.top) {
            popup.classList.add('menu-up');
          }
        });
      }

      const preview = document.createElement('button');
      preview.type = 'button';
      preview.className = 'phrase-preview';
      preview.textContent = file ? row.name : row.body;
      preview.title = file ? `添加附件到 ${site}` : `点击插入到 ${site}`;
      const toggle = action('', '展开全文', () => {
        if (expandedCards.has(row.id)) expandedCards.delete(row.id);
        else expandedCards.add(row.id);
        paintExpanded();
        updateExpandButtons();
      });
      toggle.className = 'phrase-expand';
      toggle.hidden = true;
      function paintExpanded() {
        const expanded = expandedCards.has(row.id);
        const label = expanded ? '收起全文' : '展开全文';
        item.toggleAttribute('data-expanded', expanded);
        toggle.setAttribute('aria-expanded', String(expanded));
        toggle.setAttribute('aria-label', label);
        toggle.title = label;
      }
      paintExpanded();
      bar.append(grip, picker, spacer, toggle, palette, menu);
      item.append(bar, preview);
      if (file) item.addEventListener('mousedown', event => {
        if (event.button === 0 && !event.target.closest('.drag-handle, .card-menu, .position-picker, button:not(.phrase-preview)')) {
          event.preventDefault();
        }
      });
      if (!file && site === '豆包') phraseActions.set(item, editor => insertText(row,picker.value,editor));
      item.addEventListener('click', event => {
        if (event.target.closest(cardControl) || phraseActions.has(item)) return;
        if (!file) {
          insertText(row, picker.value);
          return;
        }
        if (attaching) return;
        attaching = true;
        insertMarkdown(site, request, row.id).then(showStatus, error => showStatus(error.message))
          .finally(() => { attaching = false; });
      });
      list.append(item);
    }
    if (!list.childElementCount) {
      const empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = !ready ? '常用语暂不可用' : keyword ? '没有匹配的常用语' : '还没有常用语';
      list.append(empty);
    }
    updateExpandButtons();
    list.scrollTop = scrollTop;
  }

  async function refresh() {
    if (busy) {
      refreshPending = true;
      return;
    }
    busy = true;
    const readError = '无法读取本地数据。请重新展开面板或刷新当前页面。';
    try {
      state = await request('read');
      ready = true;
      if (status.textContent === readError) showStatus('');
    } catch {
      showStatus(readError);
    } finally {
      finish();
    }
  }

  function finish() {
    busy = false;
    render();
    if (pendingPosition && ready) {
      const position = pendingPosition;
      pendingPosition = undefined;
      void save('position', { position });
    } else if (queuedWrites.length) {
      void save(...queuedWrites.shift());
    } else if (refreshPending) {
      refreshPending = false;
      void refresh();
    }
  }

  async function save(type, fields, afterSave, errorElement = status, onError) {
    if (busy) {
      if (['move', 'globalMode', 'panelSize', 'phraseMode', 'color', 'mdSave', 'mdUpdate', 'mdRename', 'mdDelete', 'panelAppearance', 'openingSection', 'resetLayout'].includes(type)) {
        queuedWrites.push([type, fields, afterSave, errorElement, onError]);
      }
      return;
    }
    if (!ready) {
      onError?.();
      render();
      return;
    }
    busy = true;
    try {
      state = await request(type, fields);
      showStatus('');
      afterSave?.();
    } catch (error) {
      onError?.();
      showStatus('保存失败。' + error.message, errorElement);
    } finally {
      finish();
    }
  }

  function openEditor(row) {
    editingId = row?.id;
    find('editor-title').textContent = row ? '编辑常用语' : '新增常用语';
    phraseMode.value = row?.insertMode ?? 'cursor';
    bodyInput.value = row?.body ?? '';
    showStatus('', find('edit-error'));
    editor.showModal();
    bodyInput.focus();
  }

  function toggle(open) {
    panel.hidden = !open;
    launcher.setAttribute('aria-expanded', String(open));
    if (open) {
      const applyOpening = () => {
        if (panel.hidden || !find('preferences').hidden) return;
        const stash = panel.querySelector('.message-stash');
        stash.open = state.openingSection !== 'common';
        if (state.openingSection === 'stash') stash.querySelector('summary').focus({preventScroll:true});
      };
      if (ready) applyOpening();
      else void refresh().then(applyOpening);
    }
    if (!open) launcher.focus({ preventScroll: true });
  }

  launcher.addEventListener('click', event => {
    if (event.detail && performance.now() < ignoreClickUntil) return;
    toggle(panel.hidden);
  });
  launcher.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, rect: launcher.getBoundingClientRect() };
    launcher.setPointerCapture(event.pointerId);
  });
  launcher.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.position && Math.hypot(dx, dy) < 5) return;
    const clamp = value => Math.max(0, Math.min(1, value));
    drag.position = {
      x: clamp((drag.rect.left + dx - 8) / Math.max(1, document.documentElement.clientWidth - 60)),
      y: clamp((drag.rect.top + dy - 8) / Math.max(1, document.documentElement.clientHeight - 60))
    };
    layout(drag.position);
  });
  launcher.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    const position = drag.position;
    drag = undefined;
    if (position) {
      ignoreClickUntil = performance.now() + 300;
      if (!ready || busy) {
        pendingPosition = position;
        if (!busy) void refresh();
      } else void save('position', { position });
    }
  });
  launcher.addEventListener('lostpointercapture', () => {
    if (drag) {
      drag = undefined;
      layout();
    }
  });

  find('close').onclick = () => toggle(false);
  function setSettingsOpen(open) {
    find('preferences').hidden = !open;
    panel.querySelector('.message-stash').hidden = open;
    panel.querySelector('.common-section').hidden = open;
    panel.classList.toggle('settings-open', open);
    find('settings').setAttribute('aria-pressed', String(open));
    find('settings').setAttribute('aria-expanded', String(open));
  }
  find('settings').setAttribute('aria-controls', 'preferences');
  find('settings').setAttribute('aria-expanded', 'false');
  find('settings').onclick = () => setSettingsOpen(find('preferences').hidden);
  function chooseMode(mode, errorElement = status) {
      const choice = { mode };
      requestedMode = choice;
      paintMode();
      const settle = () => { if (requestedMode === choice) requestedMode = undefined; };
      void save('globalMode', {globalMode:choice.mode}, settle, errorElement, settle);
  }
  for (const button of modeButtons) button.onclick = () => chooseMode(button.dataset.mode);
  const preferencesStatus = find('preferences-status');
  find('opening-section').onchange = event => void save('openingSection',{openingSection:event.target.value},
    () => showStatus('下次打开面板时生效。',preferencesStatus),preferencesStatus);
  find('reset-layout').onclick = () => void save('resetLayout',{},() => {
    pendingPosition = pendingSize = undefined;
    showStatus('已恢复默认布局。',preferencesStatus);
  },preferencesStatus);
  panel.addEventListener('click', event => {
    const current = event.target.closest('.card-menu');
    for (const menu of list.querySelectorAll('.card-menu[open]')) {
      if (menu !== current) menu.open = false;
    }
  });
  find('add').onclick = () => openEditor();
  search.oninput = render;
  theme.onchange = () => void save('theme', { theme: theme.value });
  find('md-rename-cancel').onclick = () => find('md-rename').close();
  find('md-rename-form').onsubmit = event => {
    event.preventDefault();
    const trimmed = find('md-name').value.trim();
    const error = find('md-rename-error');
    if (!trimmed) {
      showStatus('文件名不能为空。', error);
      return;
    }
    const name = /\.md$/i.test(trimmed) ? trimmed : trimmed + '.md';
    void save('mdRename', {id:renamingFile, name}, () => find('md-rename').close(), error);
  };
  find('cancel-edit').onclick = () => editor.close();
  find('cancel-delete').onclick = () => confirmation.close();
  find('delete').onclick = () => void save(deletingFile ? 'mdDelete' : 'delete', { id: deletingId }, () => confirmation.close(), find('confirm-text'));
  find('phrase-form').onsubmit = event => {
    event.preventDefault();
    const body = bodyInput.value;
    if (!body.trim()) {
      showStatus('请输入常用语正文。', find('edit-error'));
      return;
    }
    void save(editingId ? 'edit' : 'add', { id: editingId, body, insertMode: phraseMode.value }, () => editor.close(), find('edit-error'));
  };
  window.addEventListener('resize', () => layout(drag?.position ?? state.position));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.quickInsert || changes.quickInsertMarkdownCopies)) void refresh();
  });
  stylesheet.onload = () => { ui.hidden = false; };
  stylesheet.onerror = () => console.error('ChatRelay 无法加载界面样式。');
  void refresh();
}
