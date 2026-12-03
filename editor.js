function createPromptInserter(host, site) {
  const isDoubao = site === '豆包';
  const chatgpt = site === 'ChatGPT';
  const richEditor = '.ql-editor[contenteditable="true"]';
  const mainEditor = chatgpt
    ? '[data-composer-input][contenteditable="true"], [data-composer-input] [contenteditable="true"], #prompt-textarea[contenteditable="true"], textarea#prompt-textarea'
    : 'rich-textarea ' + richEditor + '[role="textbox"]';
  const inlineForm = chatgpt
    ? '[data-content-search-unit-key$=":user"], [data-turn="user"], [data-message-author-role="user"]'
    : 'user-query-content .edit-form';
  const inlineEditor = chatgpt ? '[contenteditable="true"], textarea' : richEditor + ', textarea';
  const inlineSelector = `:is(${inlineForm}) :is(${inlineEditor})`;
  const relocalize = `原光标位置无法确认。请重新点击 ${site} 输入框定位光标，再插入。`;
  let caret;
  let composingEditor;
  let inserting = false;

  function visible(element) {
    return element.getClientRects().length && getComputedStyle(element).visibility === 'visible';
  }

  function isInline(editor) {
    return !!editor && (isDoubao ? doubao.inline(editor) : !!editor.closest(inlineForm));
  }

  function isEditor(editor) {
    if (isDoubao) return !!editor?.matches(doubao.editable) && (isInline(editor) || editor === doubao.draftEditor());
    return !!editor?.matches(mainEditor) ||
      (isInline(editor) && editor.matches(inlineEditor) && !editor.matches(mainEditor));
  }

  function findEditor(bottomOnly = false) {
    let candidates;
    if (isDoubao) {
      if (bottomOnly) return doubao.draftEditor();
      const history = doubao.historyEditorState();
      candidates = history.open ? history.editors : [doubao.draftEditor()].filter(Boolean);
    } else {
      const inline = [...document.querySelectorAll(inlineSelector)].filter(editor =>
        visible(editor) && (!chatgpt || !editor.matches(mainEditor)));
      const editingMessage = chatgpt ? inline.length > 0 : [...document.querySelectorAll(inlineForm)].some(visible);
      candidates = editingMessage && !bottomOnly ? inline :
        [...document.querySelectorAll(mainEditor)].filter(editor => !isInline(editor));
    }
    const editors = candidates.filter(editor => visible(editor) &&
      !editor.matches(':disabled, [readonly], [aria-disabled="true"]'));
    if (editors.length === 1) return editors[0];
    if (editors.includes(document.activeElement)) return document.activeElement;
    if (caret?.route === location.href && editors.includes(caret.editor)) return caret.editor;
    return null;
  }

  function remember() {
    const editor = document.activeElement;
    if (inserting || editor === composingEditor || !isEditor(editor)) return;
    const inline = isInline(editor);
    if (editor instanceof HTMLTextAreaElement) {
      const offset = editor.selectionDirection === 'backward' ? editor.selectionStart : editor.selectionEnd;
      caret = { route: location.href, editor, inline, draft: editor.value, offset };
      return;
    }
    const selection = document.getSelection();
    let node = selection?.focusNode;
    if (!node || !editor.contains(node)) return;
    // A replaced paragraph can leave a browser-generated selection on the editor root.
    if (node === editor && !editor.classList.contains('ql-blank') && !inline && !isDoubao && editor.textContent) return;

    // Save the focus end of a selection so inserting never replaces selected text.
    const path = [];
    while (node !== editor) {
      const parent = node.parentNode;
      path.unshift(Array.prototype.indexOf.call(parent.childNodes, node));
      node = parent;
    }
    caret = { route: location.href, editor, inline, draft: editor.innerHTML, path, offset: selection.focusOffset };
  }

  document.addEventListener('selectionchange', remember);
  document.addEventListener('focusin', remember);
  document.addEventListener('input', remember);
  document.addEventListener('select', remember, true);
  document.addEventListener('compositionstart', event => {
    if (isEditor(event.target)) composingEditor = event.target;
  }, true);
  document.addEventListener('compositionend', event => {
    if (event.target !== composingEditor) return;
    composingEditor = undefined;
    remember();
  }, true);
  host.addEventListener('pointerdown', remember, true);

  function insertionText(current, text, mode) {
    if (!current) return { text, separatorAfter: false };
    if (mode === 'start' && !text.endsWith('\n') && !current.startsWith('\n')) {
      return { text: text + '\n', separatorAfter: true };
    }
    if (mode === 'end' && !text.startsWith('\n') && !current.endsWith('\n')) {
      return { text: '\n' + text, separatorAfter: false };
    }
    return { text, separatorAfter: false };
  }

  function matchesCaret(editor, draft) {
    const inline = isInline(editor);
    return caret?.route === location.href && caret.inline === inline && caret.draft === draft &&
      (!inline || caret.editor === editor);
  }

  function insertPlain(editor, body, mode, bottomOnly) {
    const draft = editor.value;
    const route = location.href;
    if (mode === 'cursor') {
      remember();
      if (!matchesCaret(editor, draft) || !Number.isInteger(caret.offset) ||
          caret.offset < 0 || caret.offset > draft.length) return relocalize;
    }
    const offset = mode === 'cursor' ? caret.offset : mode === 'start' ? 0 : draft.length;
    const { text, separatorAfter } = insertionText(draft, body, mode);
    if (editor.maxLength >= 0 && draft.length + text.length > editor.maxLength) {
      return `插入后会超过 ${site} 编辑框的字数上限。`;
    }

    inserting = true;
    try {
      editor.focus({ preventScroll: true });
      if (document.activeElement !== editor || findEditor(bottomOnly) !== editor ||
          route !== location.href || editor.value !== draft) return relocalize;
      editor.setSelectionRange(offset, offset);
      if (!document.execCommand('insertText', false, text)) {
        return `${site} 编辑框未接受插入。请重新点击编辑框后重试。`;
      }
      if (separatorAfter && editor.isConnected) {
        const end = offset + text.length - 1;
        editor.setSelectionRange(end, end);
      }
      return '';
    } finally {
      inserting = false;
      remember();
    }
  }

  function insert(body, mode, bottomOnly = false, expectedHistoryEditor) {
    const editor = findEditor(bottomOnly);
    if (expectedHistoryEditor !== undefined && (!expectedHistoryEditor || editor !== expectedHistoryEditor)) {
      return '豆包历史修改框已关闭或还没就绪。请重新打开修改框后再插入。';
    }
    if (!editor) return `找不到可用的 ${site} 输入框。请打开对话或刷新页面后重试。`;

    if (editor === composingEditor) return `请先完成 ${site} 输入框里正在输入的文字，再插入。`;

    if (isDoubao && mode === 'cursor' && isInline(editor) && caret?.editor !== editor) {
      remember();
      if (caret?.editor !== editor) mode = 'end';
    }
    const normalized = body.replace(/\r\n?/g, '\n');
    if (editor instanceof HTMLTextAreaElement) return insertPlain(editor, normalized, mode, bottomOnly);

    const draft = editor.innerHTML;
    const route = location.href;
    const range = document.createRange();
    let text = normalized;
    let separatorAfter = false;
    if (mode === 'cursor') {
      remember();
      if (!matchesCaret(editor, draft) || !caret.path) return relocalize;
      const node = caret.path.reduce((parent, index) => parent?.childNodes[index], editor);
      if (!node || caret.offset > (node.nodeType === Node.TEXT_NODE ? node.length : node.childNodes.length)) {
        return relocalize;
      }
      range.setStart(node, caret.offset);
      range.collapse(true);
    } else {
      range.selectNodeContents(editor);
      const atStart = mode === 'start';
      range.collapse(atStart);
      const first = editor.firstChild;
      const empty = !first || (editor.childNodes.length === 1 && first.nodeName === 'P' &&
        (!first.firstChild || (first.childNodes.length === 1 && first.firstChild.nodeName === 'BR')));
      ({ text, separatorAfter } = insertionText(empty ? '' : editor.innerText, normalized, mode));
    }

    inserting = true;
    try {
      editor.focus({ preventScroll: true });
      if (document.activeElement !== editor || findEditor(bottomOnly) !== editor ||
          location.href !== route || editor.innerHTML !== draft || !editor.contains(range.startContainer)) {
        return `${site} 输入框刚刚发生变化。请重新点击输入框定位光标，再插入。`;
      }
      const selection = document.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      if (!document.execCommand('insertText', false, text)) {
        return `${site} 输入框未接受插入。请重新点击输入框后重试。`;
      }
      if (separatorAfter && editor.contains(selection.focusNode)) {
        selection.modify('move', 'backward', 'character');
      }
      return '';
    } finally {
      inserting = false;
      remember();
    }
  };
  function draftAttachments(editor) {
    const attachmentScope = chatgpt
      ? editor.closest('[data-testid="composer"], [data-testid="composer-container"], #thread-bottom') ?? editor.closest('form')
      : editor.closest('.input-area-container, input-area-v2, input-area') ?? editor.closest('.text-input-field, form');
    const unsentComposer = attachmentScope && !attachmentScope.closest(inlineForm);
    const tileSelector = chatgpt
      ? '[data-testid*="attachment"], [data-testid*="file-preview"], [data-testid*="file-tile"], [data-testid*="file-card"], [data-file-id], [data-file-name], [data-filename], [class*="file-preview"]'
      : 'uploader-file-preview, file-preview, [data-test-id*="file-preview"], .gem-attachment-close-button';
    const nativeRemove = chatgpt
      ? '[data-testid*="remove-attachment"], [data-testid*="remove-file"], [data-testid*="remove-image"]'
      : 'uploader-file-preview [data-test-id="cancel-button"], uploader-file-preview .gem-attachment-close-button button, [data-test-id*="remove-attachment"], [data-test-id*="remove-file"], [data-test-id*="delete-file"]';
    const messageSelector = chatgpt ? '[data-turn], [data-message-author-role], [data-content-search-unit-key]' : 'user-query, model-response';
    const inDraft = element => !element.closest(messageSelector);
    function attachmentControls() {
      if (!unsentComposer) return [];
      return [...attachmentScope.querySelectorAll('button, [role="button"]')].filter(button => {
        if (!inDraft(button) || button.matches(':disabled, [aria-disabled="true"], [type="submit"]') || !visible(button)) return false;
        if (button.matches(nativeRemove)) return true;
        const label = (button.getAttribute('aria-label') || button.title || button.textContent).trim();
        if (/^(?:remove|delete) (?:attachment|file|image|photo)\b|^(?:移除|删除)(?:附件|文件|图片|照片|已上传)/i.test(label)) return true;
        const tile = button.closest(tileSelector);
        const namedFile = /\.(?:md|pdf|txt|png|jpe?g|webp|docx?|xlsx?|pptx?|csv|zip|json)(?:$|[\s”"])|(?:附件|文件|图片|照片)/i;
        if (namedFile.test(label) && /^(?:remove|delete|移除|删除)\s*/i.test(label)) return true;
        if (!tile || tile === attachmentScope || !inDraft(tile)) return false;
        if (/^(?:remove|delete|close|cancel upload|移除|删除|关闭|取消上传)(?:$|[ :：])/i.test(label)) return true;
        const icon = button.querySelector('svg.lucide-x, svg[data-icon="x"], svg[data-icon="close"], [fonticon="close"], mat-icon');
        return /^(?:×|✕|✖)$/.test(label) || (!label && !!icon &&
          (icon.tagName.toLowerCase() !== 'mat-icon' || icon.textContent.trim() === 'close'));
      });
    }
    const remaining = () => attachmentControls().length || Number(!!(unsentComposer &&
      [...attachmentScope.querySelectorAll(tileSelector)].some(node =>
        inDraft(node) && visible(node) && (node.matches('uploader-file-preview, file-preview') ||
          node.querySelector('img, canvas, [role="img"]') || node.matches('img, canvas, [role="img"]') || node.textContent.trim()))));
    return {attachmentControls, remaining, verified:!!unsentComposer};
  }

  insert.clearDraft = async () => {
    const editor = findEditor(true);
    if (!editor) throw Error('找不到当前对话的底部输入框。');
    if (editor === composingEditor) throw Error('请先结束正在进行的文字输入。');
    const route = location.href;
    editor.focus({preventScroll:true});
    if (location.href !== route || document.activeElement !== editor || findEditor(true) !== editor) {
      throw Error('输入框已切换，请重试。');
    }
    if (editor instanceof HTMLTextAreaElement) editor.select();
    else document.getSelection().selectAllChildren(editor);
    document.execCommand('delete');
    if ((editor instanceof HTMLTextAreaElement ? editor.value : editor.innerText).trim()) {
      throw Error('网页未清空草稿，请检查输入框。');
    }
    if (isDoubao) return doubao.clearAttachments(editor, () => location.href === route && findEditor(true) === editor);
    const attachments = draftAttachments(editor);
    const {attachmentControls} = attachments;
    let removed = 0;
    const attempted = new WeakSet();
    for (let round = 0; round < 40; round++) {
      if (location.href !== route || !editor.isConnected || findEditor(true) !== editor) {
        throw Error('对话已切换，停止清空。');
      }
      const buttons = attachmentControls();
      const button = buttons.find(candidate => !attempted.has(candidate));
      if (!button) break;
      attempted.add(button);
      button.click();
      await new Promise(resolve => setTimeout(resolve,110));
      if (!attachmentControls().includes(button)) removed++;
    }
    return {removed, remaining:attachments.remaining(), verified:attachments.verified};
  };
  if (isDoubao) insert.captureHistoryEditor = () => {
    remember();
    return doubao.historyEditorState().open ? findEditor() : undefined;
  };
  return insert;
}
