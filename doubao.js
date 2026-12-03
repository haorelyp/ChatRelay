const doubao = (() => {
  const editable = 'textarea, [contenteditable="true"], [contenteditable="plaintext-only"]';
  const editEngine = '[data-input-engine-instance-id^="message-edit-"]';
  const editPanel = editEngine + ', [data-testid="message_edit"], [data-testid="message-edit"]';
  const composer = '[data-chat-input], [data-testid="chat_input"]';
  const mainEditor = `:is([data-testid="chat_input_input"], [data-testid="chat_input_editor"]) :is(${editable}), :is([data-testid="chat_input_input"], [data-testid="chat_input_editor"]):is(${editable})`;
  const sendBoundary = '[data-send-message-boundary]';
  const user = sendBoundary + ', [data-testid="send_message"], [data-message-role="user"], [data-message-author-role="user"]';
  const turn = '[data-message-id]';
  const other = '[data-testid="receive_message"], [data-message-role="assistant"], [data-message-author-role="assistant"], [data-thinking-box]';
  const bubble = '[class*="bg-g-send-msg-bubble-bg"]';
  const body = '[data-testid="message_text_content"], [class*="message-text-"]';
  const tile = '[data-testid="attachment-image-card"], [data-testid="attachment-file-card"], [data-testid="input-attachment-card"], [data-testid="attachment_file_item"], [data-testid="message_image_content"], [class*="ref-single-image-"], [class*="ref-multi-image-"]';
  const name = '[data-testid="message_nested_content_file_name"]';
  const file = '[data-testid="attachment_file_item"], a[download], [data-file-name], ' + name;
  const namedCard = '[data-testid="attachment-image-card"], [data-testid="attachment-file-card"]';
  const historyMedia = '[data-testid="message_attachment_grid"], [data-testid="message_image_content"], [class*="ref-image-list-"], [class*="ref-single-image-"], [class*="ref-multi-image-"]';
  const image = 'img, [class*="ref-multi-image-"][style*="background-image"]';
  const imageName = /\.(?:webp|jpe?g|jfif|jijf|png|gif|bmp|avif)$/i;
  const composerInputs = new WeakMap();
  const remove = '[data-testid="attachment-delete-btn"], [data-testid="message_nested_content_file_delete"], [data-testid*="remove-attachment"], [data-testid*="remove-image"], [data-testid*="remove-file"], [data-testid*="delete-image"], [class*="delete-button-"]';
  const visible = node => !!node?.getClientRects().length && getComputedStyle(node).visibility === 'visible';

  function scope(editor) {
    return editor.closest(composer);
  }

  function inline(editor) {
    if (editor.closest(editPanel + ', ' + user)) return true;
    if (scope(editor)) return false;
    for (let parent = editor.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      if (parent.querySelector(composer) || parent.matches('main, [role="main"]')) return false;
      if ([...parent.querySelectorAll(editable)].some(field => field !== editor && !field.contains(editor) && !editor.contains(field) && visible(field))) return false;
      const labels = [...parent.querySelectorAll('button, [role="button"]')].filter(visible)
        .flatMap(node => [node.getAttribute('aria-label'), node.title, node.textContent].filter(Boolean).map(label => label.trim()));
      if (labels.some(label => /^(取消|Cancel)$/i.test(label)) &&
          labels.some(label => /^(确认|确定|保存|发送|修改|完成|Save|Confirm|Send)$/i.test(label))) return true;
    }
    return false;
  }

  function historyEditorState() {
    const fields = [...document.querySelectorAll(editable)].filter(field => visible(field) && inline(field));
    const primary = fields.filter(field => field.closest(editPanel));
    const candidates = primary.length ? primary : fields;
    const editors = candidates.filter(field => !candidates.some(other => field !== other && field.contains(other)));
    const open = editors.length > 0 || [...document.querySelectorAll(editEngine)].some(visible);
    return {open, editors};
  }

  function draftEditor() {
    const fields = [...document.querySelectorAll(mainEditor)].filter(node =>
      visible(node) && scope(node) && !inline(node) && !node.matches(':disabled, [readonly], [aria-disabled="true"]'));
    return fields.length === 1 ? fields[0] : null;
  }

  function messageRoot(marker) {
    if (marker.closest(other + ', ' + composer)) return null;
    const boundary = marker.closest(user);
    const media = marker.closest(historyMedia + ', ' + file);
    const local = boundary ?? marker.closest(bubble) ?? media;
    if (!local) return null;

    const initial = parts(local);
    let best = local;
    for (let parent = local.parentElement, depth = 0;
         parent && depth < 7 && !parent.matches('main, body, [role="main"]');
         parent = parent.parentElement, depth++) {
      if (parent.querySelector(other + ', ' + composer)) break;
      const content = parts(parent);
      if (content.texts.length > 1) break;
      if (!content.texts.length || !(content.images.length || content.files.length)) continue;

      const hasUserText = content.texts[0].closest(user + ', ' + bubble);
      if (!hasUserText) continue;
      const textBox = content.texts[0].getBoundingClientRect();
      const mediaNodes = [...content.images, ...content.files];
      const boxes = mediaNodes.map(node => node.getBoundingClientRect());
      const aligned = fitsMessage(textBox,{
        left:Math.min(...boxes.map(box => box.left)),
        right:Math.max(...boxes.map(box => box.right)),
        top:Math.min(...boxes.map(box => box.top)),
        bottom:Math.max(...boxes.map(box => box.bottom))
      });
      if (!aligned || boxes.some(box => Math.max(textBox.top - box.bottom, box.top - textBox.bottom) > 160)) break;
      const onlyOneRow = parent.matches(turn) &&
        ![...parent.querySelectorAll(turn)].some(row => row.querySelector(body));
      const sharesBranch = [...parent.children].some(child =>
        child.contains(content.texts[0]) && mediaNodes.some(node => child.contains(node)));
      if (onlyOneRow || sharesBranch || !initial.texts.length || !initial.images.length && !initial.files.length) {
        best = parent;
        break;
      }
    }
    return best;
  }

  function fitsMessage(text, asset) {
    const gap = Math.max(text.top - asset.bottom, asset.top - text.bottom, 0);
    return gap <= 64 && (Math.abs(text.right - asset.right) <= 150 ||
      asset.left <= text.right && asset.right >= text.left);
  }

  function attachmentFile(node) {
    const link = node.closest('a[href]') ?? node.querySelector('a[href]');
    const filename = node.querySelector(name) ?? node;
    const label = link?.download || filename.getAttribute('data-file-name') || node.getAttribute('data-file-name') ||
      filename.getAttribute('aria-label') || filename.title || filename.innerText?.trim();
    const url = node.getAttribute('data-download-url') || node.getAttribute('data-file-url') || link?.href;
    return {label, url};
  }

  function isLongThumbnail({width, height}) {
    return Math.min(width,height) >= 8 && Math.max(width,height) >= 96;
  }

  function parts(message) {
    const nodes = selector => [
      ...(message.matches(selector) ? [message] : []),
      ...message.querySelectorAll(selector)
    ].filter(node => visible(node) && !node.closest(other + ', ' + composer));
    const media = tile + ', ' + historyMedia;
    const attachments = nodes(file).filter(node => !node.parentElement.closest(file) && !node.matches('a[download]:has(img)'));
    const namedImages = attachments.filter(node => imageName.test(attachmentFile(node).label?.trim() ?? ''));
    const imageCards = new Set(namedImages.map(node => {
      const card = node.closest(namedCard);
      return card && message.contains(card) && imageName.test(attachmentFile(card).label?.trim() ?? '') ? card : node;
    }));
    const files = attachments.filter(node => !namedImages.includes(node));
    const classifiedAttachments = [...attachments, ...imageCards];
    const images = nodes(image + ', ' + file + ', ' + namedCard).filter(node => {
      if (imageCards.has(node)) return true;
      if (!node.matches(image) || classifiedAttachments.some(attachment => attachment.contains(node))) return false;
      const box = node.getBoundingClientRect();
      return !!node.closest(media) ||
        (!node.closest(body) && (box.width >= 48 && box.height >= 48 || isLongThumbnail(box)));
    });
    const preferred = nodes(body).filter(node => !node.querySelector(body) && !node.closest(media + ', ' + file));
    const texts = preferred.length ? preferred : nodes(bubble).filter(node =>
      !node.querySelector(bubble) && !node.closest(media + ', ' + file));
    return {texts, images, files};
  }

  function inputBounds(node,isText) {
    // Use the rendered bubble, including its collapsed boundary, rather than hidden overflow.
    const wrapper = isText && node.closest(bubble);
    if (wrapper && !wrapper.querySelector(historyMedia + ', ' + file + ', ' + other)) node = wrapper;
    const {left,right,top,bottom} = node.getBoundingClientRect();
    const rect = {left,right,top,bottom};
    for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
      const box = parent.getBoundingClientRect();
      if (style.overflowX !== 'visible') {
        rect.left = Math.max(rect.left,box.left);
        rect.right = Math.min(rect.right,box.right);
      }
      if (style.overflowY !== 'visible') {
        rect.top = Math.max(rect.top,box.top);
        rect.bottom = Math.min(rect.bottom,box.bottom);
      }
    }
    return rect;
  }

  function geometry(nodes) {
    const boxes = nodes.map(node => node.getBoundingClientRect());
    return {
      left:Math.min(...boxes.map(box => box.left)),
      right:Math.max(...boxes.map(box => box.right)),
      top:Math.min(...boxes.map(box => box.top)),
      bottom:Math.max(...boxes.map(box => box.bottom))
    };
  }

  function precedingMedia(text, historyNodes) {
    const bounds = text.getBoundingClientRect();
    const before = Node.DOCUMENT_POSITION_PRECEDING;
    const following = Node.DOCUMENT_POSITION_FOLLOWING;
    const candidates = new Map();
    let previousMessage;
    for (const node of historyNodes) {
      if (!(text.compareDocumentPosition(node) & before)) break;
      if (!visible(node) || node.closest(composer)) continue;
      if (node.matches(other + ', ' + body) && !node.contains(text) && !node.closest(historyMedia + ', ' + file)) {
        previousMessage = node;
        continue;
      }
      if (node.closest(other + ', ' + body) || node.matches(bubble)) continue;
      const card = node.closest(namedCard);
      const attachment = card && imageName.test(attachmentFile(card).label?.trim() ?? '')
        ? card : node.parentElement.closest(file) ?? node;
      const group = node.closest('[data-testid="message_attachment_grid"], [class*="ref-image-list-"]') ?? attachment;
      if (!candidates.has(group)) {
        const {images, files} = parts(group);
        if (images.length || files.length) candidates.set(group,{images,files});
      }
    }
    const matched = {images:[],files:[]};
    const nearby = [];
    const conversation = text.closest('main, [role="main"]');
    for (const [group, assets] of candidates) {
      if (previousMessage && !(previousMessage.compareDocumentPosition(group) & following)) continue;
      if (conversation !== group.closest('main, [role="main"]')) continue;
      const box = geometry([...assets.images,...assets.files]);
      const gap = bounds.top - box.bottom;
      if (gap >= -4 && gap <= 64) nearby.push({box,assets});
    }

    // The rightmost thumbnail aligns with the text; the remaining thumbnails sit beside it.
    const row = new Set(nearby.filter(({box}) => Math.abs(bounds.right - box.right) <= 52));
    for (const anchor of row) {
      for (const candidate of nearby) {
        const a = anchor.box;
        const b = candidate.box;
        const overlap = Math.min(a.bottom,b.bottom) - Math.max(a.top,b.top);
        const horizontalGap = Math.max(a.left-b.right,b.left-a.right,0);
        if (overlap >= Math.min(a.bottom-a.top,b.bottom-b.top) * 0.6 && horizontalGap <= 24) {
          row.add(candidate);
        }
      }
    }
    for (const candidate of nearby) {
      if (!row.has(candidate)) continue;
      matched.images.push(...candidate.assets.images);
      matched.files.push(...candidate.assets.files);
    }
    return matched;
  }

  function pick(target, x, y) {
    if (target instanceof Element && target.closest(other + ", " + composer)) return null;
    const identity = [user, bubble, historyMedia, file].join(', ');
    const marker = target instanceof Element && target.closest(identity);
    const direct = marker && messageRoot(marker);
    const roots = new Set(direct ? [direct] : []);
    const near = box => y >= box.top - 5 && y <= box.bottom + 440;
    for (const node of document.querySelectorAll(identity)) {
      if (visible(node) && near(node.getBoundingClientRect())) {
        const message = messageRoot(node);
        if (message) roots.add(message);
      }
    }
    const groups = [...roots].map(parts);
    // A user image can be a preceding sibling outside the text's message row.
    const textAnchors = [...document.querySelectorAll(body + ', ' + bubble)].filter(node => {
      if (!visible(node) || node.closest(other + ', ' + composer) ||
          !node.closest(user + ', ' + bubble) || node.querySelector(body + ', ' + bubble)) return false;
      const box = node.getBoundingClientRect();
      return y >= box.top - 480 && y <= box.bottom + 4 && x >= box.left - 56 && x <= box.right + 56;
    });
    if (textAnchors.length) {
      const historyNodes = document.querySelectorAll([body,bubble,other,historyMedia,file,image].join(', '));
      for (const text of textAnchors) {
        const owned = groups.find(group => group.texts.includes(text)) ?? {texts:[text],images:[],files:[]};
        const preceding = precedingMedia(text,historyNodes);
        groups.push({
          texts:owned.texts,
          images:[...new Set([...owned.images,...preceding.images])],
          files:[...new Set([...owned.files,...preceding.files])]
        });
      }
    }

    let result;
    for (const {texts,images,files} of groups) {
      const firstText = texts[0];
      const inUserInput = node => !firstText || !!(node.compareDocumentPosition(firstText) & Node.DOCUMENT_POSITION_FOLLOWING);
      const inputImages = images.filter(inUserInput);
      const inputFiles = files.filter(inUserInput);
      const nodes = [...texts,...inputImages,...inputFiles];
      if (!nodes.length) continue;
      const boxes = nodes.map(node => inputBounds(node,texts.includes(node)))
        .filter(rect => rect.right > rect.left && rect.bottom > rect.top);
      if (!boxes.length) continue;
      const bounds = {
        left:Math.min(...boxes.map(rect => rect.left)),
        right:Math.max(...boxes.map(rect => rect.right)),
        top:Math.min(...boxes.map(rect => rect.top)),
        bottom:Math.max(...boxes.map(rect => rect.bottom))
      };
      const left = bounds.left - 4;
      const top = bounds.top - 4;
      const right = bounds.right + 4;
      const bottom = bounds.bottom + 4;
      if (x < left || x > right || y < top || y > bottom) continue;
      const area = (right - left) * (bottom - top);
      const sharesContent = result?.nodes.some(node => nodes.includes(node));
      if (!result || (sharesContent && nodes.length !== result.nodes.length
        ? nodes.length > result.nodes.length : area < result.area)) {
        result = {texts,images:inputImages,files:inputFiles,left,top,right,bottom,area,nodes};
      }
    }
    return result;
  }

  function describe({texts, images, files}) {
    const entries = texts.map(node => ({kind:'text', text:(node.innerText || node.textContent || '').trim()})).filter(item => item.text);
    for (const node of images) {
      const card = node.matches(file + ', ' + namedCard) && !node.matches('a[download]:has(img)') ? attachmentFile(node) : null;
      const previewSelector = 'img, [style*="background-image"]';
      const thumbnail = !card || node.matches(previewSelector) ? node :
        [...node.querySelectorAll(previewSelector)].find(candidate => {
          const box = candidate.getBoundingClientRect();
          return box.width >= 40 && box.height >= 40 || isLongThumbnail(box);
        });
      const previewUrl = thumbnail?.currentSrc || thumbnail?.src ||
        thumbnail?.style.backgroundImage.match(/^url\(["']?(.*?)["']?\)$/)?.[1];
      const original = thumbnail?.closest('[data-original-src]')?.getAttribute('data-original-src') ||
        node.closest('[data-original-src]')?.getAttribute('data-original-src') ||
        node.closest('a[download]')?.href || card?.url;
      const url = original || previewUrl;
      entries.push({kind:'image', name:card?.label?.trim() || node.getAttribute('data-file-name') || '', url, previewUrl,
        preview:!original, failure:url ? undefined : '豆包未提供可读取的图片地址。'});
    }
    for (const node of files) {
      const {label, url} = attachmentFile(node);
      entries.push({kind:'file', name:label || '附件', url, failure:url ? undefined : '豆包未提供原文件下载地址。'});
    }
    return entries;
  }

  function removable(editor, composerRoot) {
    const inDraft = node => !editor.contains(node) && !node.closest(user + ', ' + other);
    const controls = [...composerRoot.querySelectorAll(remove + ', button[aria-label], [role="button"][aria-label]')].filter(node => {
      if (!inDraft(node) || node.matches(':disabled, [aria-disabled="true"], [type="submit"]')) return false;
      return node.matches(remove) || /^(?:删除|移除)(?:图片|文件|附件)|^(?:remove|delete) (?:image|file|attachment)\b/i.test(node.getAttribute('aria-label') || '');
    });
    for (const preview of thumbnails(editor, composerRoot)) {
      const box = preview.getBoundingClientRect();
      const wrap = preview.matches(tile) ? preview : preview.parentElement;
      if (!wrap || wrap === composerRoot) continue;
      for (const node of wrap.querySelectorAll('button, [role="button"], [class*="close"], [class*="delete"]')) {
        if (!inDraft(node) || node.matches(':disabled, [aria-disabled="true"], [type="submit"]')) continue;
        const label = (node.getAttribute('aria-label') || node.title || node.textContent).trim();
        if (label && !/^(?:删除|移除|关闭|取消上传|remove|delete|close|×|✕|✖)/i.test(label)) continue;
        const bounds = node.getBoundingClientRect();
        if (bounds.width > 0 && bounds.width <= 36 && bounds.height <= 36 &&
            Math.abs(bounds.left + bounds.width / 2 - box.right) <= 16 &&
            Math.abs(bounds.top + bounds.height / 2 - box.top) <= 16) controls.push(node);
      }
    }
    return [...new Set(controls)];
  }

  function thumbnails(editor, composerRoot) {
    return [...composerRoot.querySelectorAll(tile + ', img, [style*="background-image"]')].filter(node => {
      if (editor.contains(node) || node.closest(user + ', ' + other) || !visible(node)) return false;
      const box = node.getBoundingClientRect();
      return node.matches(tile) || box.width >= 32 && box.height >= 32 && box.bottom <= editor.getBoundingClientRect().top + 24;
    });
  }

  async function clearAttachments(editor, isCurrent) {
    const composerRoot = scope(editor);
    if (!composerRoot) return {removed:0, remaining:0, verified:false};
    const attempted = new WeakSet();
    const hovered = new WeakSet();
    let removed = 0;
    for (let round = 0; round < 80; round++) {
      if (!isCurrent() || scope(editor) !== composerRoot) throw Error('对话已切换，停止清空。');
      const controls = removable(editor, composerRoot);
      const button = controls.find(node => !attempted.has(node));
      const card = button?.closest(tile);
      if (button) {
        attempted.add(button);
        button.dispatchEvent(new MouseEvent('click',{bubbles:true, cancelable:true, composed:true}));
        await new Promise(resolve => setTimeout(resolve,90));
        if (card ? !card.isConnected : !button.isConnected) removed++;
        continue;
      }
      const preview = thumbnails(editor, composerRoot).find(node => !hovered.has(node));
      if (!preview) break;
      hovered.add(preview);
      const target = preview.querySelector('img') ?? preview;
      target.dispatchEvent(new PointerEvent('pointerover',{bubbles:true, composed:true}));
      target.dispatchEvent(new MouseEvent('mouseover',{bubbles:true, composed:true}));
      await new Promise(resolve => setTimeout(resolve,65));
    }
    return {removed, remaining:removable(editor, composerRoot).length || thumbnails(editor, composerRoot).length, verified:true};
  }

  async function attach(attachment) {
    const files = Array.isArray(attachment) ? attachment : [attachment];
    const editor = draftEditor();
    const route = location.href;
    if (!editor) throw Error('找不到豆包底部草稿。');
    const composerRoot = scope(editor);
    function fileInput() {
      const local = [...composerRoot.querySelectorAll('input[type="file"]:not(:disabled)')];
      const ownInput = attachmentInputPlan(local,files)?.input;
      if (ownInput) return ownInput;
      const portal = [...document.querySelectorAll('input[type="file"][data-testid="upload-file-input"]:not(:disabled)')]
        .filter(input => !input.closest(user + ', ' + other) && !scope(input));
      return portal.length === 1 ? attachmentInputPlan(portal,files)?.input : null;
    }
    const current = () => route === location.href && draftEditor() === editor;
    const isImage = files.every(file => file.type.startsWith('image/'));
    let input = fileInput();
    if (!input) {
      const upload = composerRoot.querySelector('button[data-testid="upload_file_button"]:not(:disabled)');
      if (upload && upload.getAttribute('aria-expanded') !== 'true') upload.click();
      for (let i = 0; upload && !input && i < 12; i++) {
        await new Promise(resolve => setTimeout(resolve,75));
        if (!current()) throw Error('豆包对话已切换。');
        input = fileInput();
      }
    }
    if (!current()) throw Error('豆包对话已切换。');
    if (!input && !isImage) throw Error('豆包未开放适用的文件上传入口。');
    const compatible = await compatibleAttachmentFiles(files,input);
    if (!current() || input && !input.isConnected) throw Error('豆包附件入口已变化，请重试。');
    const transfer = new DataTransfer();
    for (const file of compatible) transfer.items.add(file);
    const before = new Set(thumbnails(editor, composerRoot));
    if (input) {
      if (input.files.length && input.files !== composerInputs.get(input)) {
        throw Error('豆包正在处理另一组文件，请稍后重试。');
      }
      input.files = transfer.files;
      composerInputs.set(input,input.files);
      input.dispatchEvent(new Event('change',{bubbles:true, composed:true}));
    } else {
      editor.focus({preventScroll:true});
      if (!current() || document.activeElement !== editor) throw Error('豆包输入框已切换。');
      editor.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true,composed:true}));
    }
    for (let i = 0; current() && i < 24; i++) {
      if (thumbnails(editor, composerRoot).some(node => !before.has(node))) return '豆包草稿已出现附件，请确认上传状态。';
      await new Promise(resolve => setTimeout(resolve,85));
    }
    const error = Error('豆包未显示图片或文件，请检查附件栏、网站格式限制或登录提示。清空草稿后可以重新添加。');
    error.handoffUnknown = true;
    throw error;
  }

  return {editable, mainEditor, inline, historyEditorState, draftEditor, pick, describe, clearAttachments, attach};
})();

function attachmentAdapter(site) {
  if (site === '豆包') return doubao.attach;
  return site === 'Gemini' ? attachMarkdownToGemini : attachMarkdownToChatGPT;
}
