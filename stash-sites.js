function messageStashAdapter(site) {
  const chatgpt = site === 'ChatGPT';
  const selector = chatgpt
    ? '[data-content-search-unit-key$=":user"], [data-turn="user"], [data-message-author-role="user"]'
    : 'user-query, user-query-content';
  const geminiTurn = '.conversation-container';
  const geminiUser = 'user-query, user-query-content, .user-query-container, [data-turn="user"], [data-message-author-role="user"]';
  const geminiPrompt = '.query-text, .query-text-line, [data-test-id="query-text"], [data-testid="query-text"]';
  const geminiBody = geminiPrompt + ', .user-query-bubble-with-background, .user-query-bubble, luminous-collapsed-bubble, [data-test-id="luminous-collapsed-bubble"], .query-content';
  const geminiFileTile = 'user-query-file-preview, .query-file-preview, [data-test-id="uploaded-file"]';
  const geminiMedia = '[data-test-id="uploaded-img"], img[alt*="上传"], img[alt*="Uploaded"], ' + geminiFileTile;
  const geminiOther = 'model-response, model-response-content, response-container, .response-container, .response-content, [data-message-author-role="assistant"], rich-textarea, .edit-form, textarea, [contenteditable="true"]';
  const geminiAssets = geminiMedia + ', .file-preview-container, a[download]';
  const geminiTextDecorations = geminiOther + ', ' + geminiAssets +
    ', img, picture, svg, mat-icon, luminous-action-button, [hidden], .cdk-visually-hidden, .screen-reader-user-query-label';
  const userBoundary = '[data-turn="user"], [data-chatgpt-search-unit-key$=":user"], [data-turn-key$=":user"]';
  const chatOther = '[data-turn="assistant"], [data-message-author-role="assistant"], [data-content-search-unit-key$=":assistant"], [data-turn-key$=":assistant"], [data-testid*="generated-image"]';
  const chatBubble = '[data-testid="user-message-text"], [data-user-message-bubble], .user-message-bubble, [data-testid="collapsible-user-message-content"]';
  const chatText = chatBubble + ', .whitespace-pre-wrap';
  const fileTile = '[data-testid*="attachment"], [data-testid*="file-preview"], [data-testid*="file-tile"], [data-testid*="file-card"], [data-file-id], [data-file-name], [data-filename]';
  const namedControl = 'button, [role="button"], a[href], [title], [aria-label]';
  const fileName = /[^\s/\\<>]+\.(?:md|markdown|pdf|txt|docx?|xlsx?|pptx?|csv|json|zip|png|jpe?g|jfif|jijf|webp|gif|svg|bmp|avif)(?=$|\s)/i;
  const namedFile = node => [node.getAttribute('download'), node.getAttribute('data-file-name'),
    node.getAttribute('data-filename'), node.getAttribute('title'), node.getAttribute('aria-label'),
    ...node.querySelectorAll('[title], [data-file-name], [data-filename], [aria-label]')].map(value =>
      value instanceof Element ? value.getAttribute('data-file-name') || value.getAttribute('data-filename') || value.title || value.getAttribute('aria-label') : value)
    .map(value => value?.trim()).find(value => value && /\.[a-z0-9]{1,12}$/i.test(value)) ||
      node.innerText?.split('\n').map(line => line.trim()).find(line => fileName.test(line) && /\.[a-z0-9]{1,12}$/i.test(line)) || '';

  function geminiMarkdownName(tile) {
    const attributes = ['download', 'data-file-name', 'data-filename', 'title', 'mattooltip', 'aria-label'];
    const selector = attributes.map(attribute => '[' + attribute + ']').join(', ');
    for (const node of [tile, ...tile.querySelectorAll(selector)]) {
      for (const attribute of attributes) {
        const name = node.getAttribute(attribute)?.trim();
        if (/^[^/\\<>\r\n]+\.md$/i.test(name ?? '')) return name;
      }
    }
    const name = namedFile(tile);
    return /\.md$/i.test(name) ? name : '';
  }

  function messageNodes(roots, query, excluded) {
    const nodes = roots.flatMap(root => [
      ...(root.matches(query) ? [root] : []), ...root.querySelectorAll(query)
    ]);
    return [...new Set(nodes)].filter(node => !node.closest(excluded));
  }

  function selection(roots, parts, x, y, geminiViewport = false) {
    const boxes = parts.map(node => geminiViewport ? geminiVisibleBox(node) : node.getBoundingClientRect())
      .filter(box => box.right > box.left && box.bottom > box.top);
    if (!boxes.length) return null;
    const left = Math.min(...boxes.map(box => box.left)) - 4;
    const right = Math.max(...boxes.map(box => box.right)) + 4;
    const top = Math.min(...boxes.map(box => box.top)) - 4;
    let bottom = Math.max(...boxes.map(box => box.bottom)) + 4;
    if (geminiViewport) {
      bottom = Math.min(bottom, innerHeight);
      for (const editor of document.querySelectorAll('rich-textarea')) {
        if (editor.closest(geminiUser) || !editor.getClientRects().length) continue;
        const composer = editor.closest('.input-area-container, input-area-v2, input-area, .text-input-field') ?? editor;
        const area = composer.getBoundingClientRect();
        if (area.top > 0 && area.left < right && area.right > left) bottom = Math.min(bottom, area.top);
      }
      if (bottom <= Math.max(0, top)) return null;
    }
    if (Number.isFinite(x) && (x < left || x > right || y < top || y > bottom)) return null;
    return {roots,left,right,top,bottom};
  }

  function geminiVisibleBox(node) {
    const bounds = node.getBoundingClientRect();
    let {left, right, top, bottom} = bounds;
    for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      const clipsX = /^(auto|scroll|hidden|clip)$/.test(style.overflowX);
      const clipsY = /^(auto|scroll|hidden|clip)$/.test(style.overflowY);
      if (!clipsX && !clipsY) continue;
      const area = parent.getBoundingClientRect();
      if (clipsX) {
        left = Math.max(left, area.left);
        right = Math.min(right, area.right);
      }
      if (clipsY) {
        top = Math.max(top, area.top);
        bottom = Math.min(bottom, area.bottom);
      }
    }
    return {left, right, top, bottom};
  }

  function geminiText(node) {
    function read(container) {
      let text = '';
      for (const child of container.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          text += child.data;
          continue;
        }
        if (!(child instanceof Element) || child.matches(geminiTextDecorations)) continue;
        if (child.matches('button') && !child.matches(geminiBody) && !child.querySelector(geminiBody)) continue;
        if (!child.getClientRects().length && getComputedStyle(child).display === 'none') continue;
        // Gemini can hide the rendered prompt from accessibility while showing it in the bubble.
        if (child.matches('[aria-hidden="true"]') && !child.getClientRects().length &&
            getComputedStyle(child).display !== 'contents' && !child.querySelector(geminiPrompt)) continue;
        if (child.matches('br')) {
          text += '\n';
          continue;
        }
        const content = read(child);
        if (child.matches('div, p, pre, li, blockquote, .query-text-line')) {
          if (text && !text.endsWith('\n')) text += '\n';
          text += content;
          if (!content.endsWith('\n')) text += '\n';
        } else {
          text += content;
        }
      }
      return text;
    }
    return read(node).replace(/^(?:[ \t]*\r?\n)+|(?:\r?\n[ \t]*)+$/g,'');
  }

  function pick(target, x, y) {
    if (!(target instanceof Element) || target.closest(chatgpt ? chatOther : geminiOther)) return null;
    if (chatgpt) {
      const boundary = target.closest(userBoundary + ', [data-testid^="conversation-turn"]');
      const author = target.closest('[data-message-author-role="user"]') ??
        boundary?.querySelector('[data-message-author-role="user"]');
      const owner = author ?? target.closest(selector) ?? (boundary?.matches(userBoundary) ? boundary : null);
      if (!owner) return null;
      const candidates = messageNodes([owner],chatText,chatOther);
      const bubbles = candidates.filter(node => node.matches(chatBubble));
      const text = (bubbles.length ? bubbles : candidates).filter((node,_,nodes) =>
        !nodes.some(parent => parent !== node && parent.contains(node)));
      const firstText = text[0];
      const area = [boundary ?? owner];
      const eligible = node => !node.closest('form, #thread-bottom, [data-composer-input]') &&
        !text.some(part => part.contains(node) || node.contains(part)) &&
        (firstText ? !!(node.compareDocumentPosition(firstText) & Node.DOCUMENT_POSITION_FOLLOWING) : owner.contains(node));
      const attachments = messageNodes(area,'img, a[download], ' + fileTile,chatOther).filter(eligible);
      // Keep named attachment cards, while excluding wrappers that also contain the message body.
      for (const node of messageNodes(area,namedControl,chatOther)) {
        if (eligible(node) && namedFile(node) &&
            !attachments.some(attachment => attachment.contains(node))) attachments.push(node);
      }
      const roots = [...text,...attachments];
      const result = selection(roots,roots,x,y);
      if (result) {
        result.textParts = text;
        result.assetRoots = attachments;
      }
      return result;
    }

    const row = target.closest(geminiTurn);
    let owner = target.closest(geminiUser);
    while (owner?.parentElement?.closest(geminiUser) && owner.parentElement.closest(geminiTurn) === row) {
      owner = owner.parentElement.closest(geminiUser);
    }
    const parent = owner?.parentElement;
    const region = row ?? (parent && !parent.matches('main, body, [role="main"]') ? parent : owner);
    if (!region) return null;
    const users = messageNodes([region],geminiUser,geminiOther).filter(node =>
      !region.contains(node.parentElement?.closest(geminiUser)));
    if (users.length > 1) return null;
    const user = users[0] ?? owner;
    const containers = messageNodes([region],geminiBody,geminiTextDecorations)
      .filter(node => node.getClientRects().length || getComputedStyle(node).display === 'contents');
    const local = containers.filter(node => user?.contains(node));
    const textParts = [];
    const text = [];
    for (const candidates of [local, containers]) {
      for (const node of candidates) {
        if (textParts.some(part => part.contains(node))) continue;
        const value = geminiText(node);
        if (!value.trim()) continue;
        textParts.push(node);
        text.push(value);
      }
      if (text.length) break;
    }
    if (!text.length && user) {
      for (const content of [...user.querySelectorAll('user-query-content'), user]) {
        const value = geminiText(content);
        if (!value.trim()) continue;
        textParts.push(content);
        text.push(value);
        break;
      }
    }
    const firstText = textParts[0];
    const attachments = messageNodes([region],geminiAssets,geminiOther)
      .filter(node => user?.contains(node) || firstText && !node.contains(firstText) &&
        !!(node.compareDocumentPosition(firstText) & Node.DOCUMENT_POSITION_FOLLOWING));
    if (!user && !textParts.length) return null;
    const parts = [...textParts,...attachments];
    const result = selection([region],parts.length ? parts : [user],x,y,true);
    if (result) {
      result.assetRoots = attachments;
      result.text = text.join('\n');
    }
    return result;
  }

  function describe(selected) {
    const textSelector = chatgpt
      ? '[data-testid="user-message-text"], [data-user-message-bubble], .whitespace-pre-wrap'
      : '.query-text';
    const attachmentSelector = chatgpt
      ? fileTile
      : geminiFileTile + ', [data-test-id="uploaded-img"]:not(img)';
    const items = [];
    const markdownCards = [];
    if (chatgpt) {
      const parts = selected.textParts.map(node => {
        const copy = node.cloneNode(true);
        copy.querySelectorAll('button, svg, [aria-hidden="true"], [hidden], ' + fileTile + ', ' + chatOther)
          .forEach(child => child.remove());
        copy.querySelectorAll('br').forEach(child => child.replaceWith('\n'));
        copy.querySelectorAll('p, li, h1, h2, h3, pre').forEach(child => child.append('\n'));
        return copy.textContent.trim();
      }).filter(Boolean);
      if (parts.length) items.push({kind:'text',text:parts.join('\n')});
    } else if (selected.text) items.push({kind:'text',text:selected.text});
    const seen = new Set();
    const geminiMarkdownTiles = chatgpt ? [] :
      messageNodes(selected.assetRoots, geminiFileTile + ', .file-preview-container', geminiOther)
        .map(tile => ({tile, name:geminiMarkdownName(tile)})).filter(({name}) => name);
    const geminiCards = geminiMarkdownTiles.filter(({tile}) =>
      !geminiMarkdownTiles.some(other => other.tile !== tile && tile.contains(other.tile)));
    const query = 'img, a[download], a[href], button, [role="button"], ' + attachmentSelector +
      (chatgpt ? '' : ', .file-preview-container');
    const candidates = messageNodes(selected.assetRoots,chatgpt ? query + ', ' + namedControl : query,chatgpt ? chatOther : geminiOther);
    for (const node of candidates) {
      if (seen.has(node)) continue;
      const wrapper = node.closest(attachmentSelector);
      const insideText = !!node.closest(chatgpt ? textSelector : geminiPrompt) && !node.closest('.file-preview-container');
      const control = chatgpt && !insideText && node.matches(namedControl) && namedFile(node);
      const tile = wrapper || (control ? node : null);
      const link = node.closest('a[download]') ?? node.querySelector('a[download]') ??
        tile?.querySelector('a[download]');
      const image = node.matches('img') ? node : node.querySelector('img:not([aria-hidden="true"])');
      const markdown = geminiCards.find(({tile}) => tile.contains(node) || image && tile.contains(image));
      if (markdown) {
        const {tile, name} = markdown;
        if (!seen.has(tile)) {
          const download = [tile, ...tile.querySelectorAll('a[download]')].find(element =>
            element.matches('a[download][href]') && element.download.trim().toLowerCase() === name.toLowerCase());
          items.push({kind:'file', name, url:download?.href || '',
            failure:download ? undefined : '网页未提供原始文件下载入口。'});
          seen.add(tile);
        }
        continue;
      }
      if (!chatgpt && node.matches('.file-preview-container') && !node.matches(attachmentSelector)) continue;
      const explicitImage = image && !insideText && (tile ||
        !chatgpt && image.closest('.file-preview-container') ||
        image.matches('[data-test-id="uploaded-img"], [data-testid*="uploaded-image"], img[alt*="Uploaded"], img[alt*="上传"]') ||
        chatgpt && !image.closest('[aria-hidden="true"]') && (image.naturalWidth >= 48 || image.width >= 48));
      if (image && !explicitImage && !link) continue;
      if (!link && !tile && !explicitImage) continue;
      if (wrapper && seen.has(wrapper) || link && seen.has(link) || image && seen.has(image) ||
          control && [...seen].some(element => element.contains(node))) continue;
      for (const element of [wrapper,link,image,control ? node : null]) if (element) seen.add(element);
      const original = image?.getAttribute('data-original-src') ||
        image?.closest('[data-original-src]')?.getAttribute('data-original-src');
      const tileName = tile ? namedFile(tile) : '';
      const jpegFileTile = !chatgpt && !insideText && tile && /\.(?:jfif|jijf)$/i.test(tileName);
      const viewerTrigger = jpegFileTile && (tile.matches('button, [role="button"]') ? tile :
        [...tile.querySelectorAll('button, [role="button"]')].find(button => {
          const label = button.getAttribute('aria-label') || button.title || '';
          return /查看|预览|open|view|preview|\.(?:jfif|jijf)\b/i.test(label) &&
            !/移除|删除|下载|remove|delete|download/i.test(label);
        }));
      const anchor = image?.closest('a[href]') ?? (control && node.matches('a[href]') ? node : null);
      const href = anchor?.href;
      const downloadable = href && /^(?:blob:|https:)/i.test(href) &&
        (/\.(?:png|jpe?g|jfif|jijf|webp|gif|pdf|md|txt)(?:$|[?#])/i.test(href) ||
          /\/(?:backend-api\/)?(?:files|file|attachment|download|usercontent)(?:[/?#]|$)/i.test(href));
      const originalUrl = link?.href || original || (downloadable ? href : '') ||
        (jpegFileTile ? tile.getAttribute('data-download-url') || tile.getAttribute('data-file-url') : '');
      const previewUrl = explicitImage ? image.currentSrc || image.src : '';
      const alternatives = explicitImage ? [
        image.getAttribute('data-full-src'), image.getAttribute('data-src'),
        image.currentSrc, image.src,
        ...Array.from(image.srcset.matchAll(/(?:^|,|\s)(https:\/\/[^\s,]+)\s+\d+(?:w|x)/g),match => match[1]).reverse()
      ].filter(Boolean) : [];
      const url = originalUrl || previewUrl;
      const name = link?.download || image?.getAttribute('data-filename') || tileName || '';
      const isImage = explicitImage || /\.(?:png|jpe?g|jfif|jijf|webp|gif|bmp|avif)$/i.test(name);
      const item = {kind:isImage ? 'image' : 'file', name, url, previewUrl, alternatives, image: explicitImage ? image : null, viewerTrigger, preview: !originalUrl && !!previewUrl,
        failure: url ? undefined : explicitImage ? '网页未开放可读取的图片。' : '网页未提供原始文件下载入口。'};
      if (chatgpt && item.kind === 'file' && /\.md$/i.test(name)) {
        const id = node.closest('[data-file-id]')?.getAttribute('data-file-id');
        const key = name.trim().toLowerCase();
        const duplicate = markdownCards.find(card => card.key === key &&
          !(id && card.id && id !== card.id) && !(url && card.url && url !== card.url));
        if (duplicate) {
          duplicate.id ||= id;
          if (url && !duplicate.url) {
            items[duplicate.index] = item;
            duplicate.url = url;
          }
          continue;
        }
        markdownCards.push({key,id,url,index:items.length});
      }
      items.push(item);
    }
    return items;
  }
  return {pick, describe};
}

async function readStashAsset(item, remaining, signal, request) {
  const url = new URL(item.url, location.href);
  const sameOrigin = url.origin === location.origin;
  const doubaoPage = /^(?:www\.)?doubao\.com$/.test(location.hostname);
  const doubaoMedia = doubaoPage && isDoubaoMediaHost(url.hostname);
  const mediaHost = doubaoMedia || /(?:^|\.)(?:googleusercontent\.com|gstatic\.com|oaiusercontent\.com|openai\.com)$/i.test(url.hostname) || isGeminiImageHost(url.hostname);
  if (!(sameOrigin && ['https:', 'blob:'].includes(url.protocol)) && !(url.protocol === 'https:' && mediaHost) &&
      !(item.kind === 'image' && /^data:image\/(png|jpeg|jpg|jfif|jijf|pjpeg|x-png|webp|gif|avif|bmp);base64,/i.test(item.url) && item.url.length < Math.ceil(STASH_ATTACHMENT_LIMIT / 3) * 4 + 128)) {
    throw Error('网页未开放原始资源读取。');
  }
  const googleImage = location.origin === 'https://gemini.google.com' && item.kind === 'image' &&
    url.protocol === 'https:' && isGeminiImageHost(url.hostname);
  let response;
  let asset;
  try {
    response = await fetch(url, {redirect:'error', credentials:sameOrigin ? 'same-origin' : 'omit', signal});
    asset = await readStashResponse(response, remaining, item.kind === 'image');
  } catch (error) {
    if (error.message.includes('容量')) throw error;
    if (doubaoMedia && url.protocol === 'https:' && !sameOrigin) {
      asset = await request('doubaoAsset',{url:url.href,limit:remaining,image:item.kind === 'image'});
    } else if (!googleImage) throw error;
    else asset = await request('googleImage',{url:url.href,limit:remaining});
    response = null;
  }
  const {mime,data,size} = asset;
  if (location.origin === 'https://gemini.google.com' && item.kind === 'file' && /\.md$/i.test(item.name) &&
      (mime.startsWith('image/') || identifyStashImage(data))) {
    throw Error('网页返回了预览图片，无法读取 Markdown 原件。');
  }
  let filename = item.name;
  const disposition = response?.headers.get('content-disposition') ?? '';
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  const quoted = disposition.match(/filename\s*=\s*"([^"]+)"/i);
  if (encoded) {
    try { filename = decodeURIComponent(encoded[1]); } catch { /* Keep the name shown by the page. */ }
  }
  else if (quoted) filename = quoted[1];
  if (item.kind === 'image') {
    const extension = STASH_IMAGE_EXTENSIONS[mime];
    const safe = filename && !/[\\/\u0000-\u001f]/.test(filename);
    const stem = safe ? filename.replace(/\.[\w-]{1,12}$/,'') : '图片-' + crypto.randomUUID().slice(0,8);
    filename = stem + '.' + extension;
  }
  if (!filename || /[\\/\u0000-\u001f]/.test(filename) || !/\.[\w-]{1,12}$/.test(filename)) {
    throw Error('无法确认原始文件名和扩展名。');
  }

  return {kind:item.kind, name:filename, mime, data, size, preview:item.preview};
}

async function readStashCandidates(item, remaining, request) {
  const sources = [...new Set([item.url, item.previewUrl, ...(item.alternatives ?? [])].filter(Boolean))];
  let last;
  let capacityError;
  for (const url of sources.slice(0,5)) {
    try {
      return await readStashAsset({...item,url,preview:item.preview || url !== item.url},
        remaining,AbortSignal.timeout(5000),request);
    } catch (error) {
      last = error;
      if (error.message.includes('容量')) capacityError = error;
    }
  }
  if (location.origin === 'https://gemini.google.com' && (item.image || item.viewerTrigger) && !capacityError) {
    try {
      return await readGeminiViewerImage(item, remaining, request, new Set(sources));
    } catch (error) {
      if (error.message.includes('容量')) throw error;
      throw Error(error.message + (last ? ' 原地址读取结果：' + last.message : ''));
    }
  }
  throw capacityError ?? last ?? Error('网页没有提供能读取的图片地址。');
}

async function readGeminiViewerImage(item, remaining, request, attempted) {
  const trigger = item.viewerTrigger ?? item.image?.closest('button, [role="button"]') ?? item.image;
  if (!trigger?.isConnected || !trigger.closest('user-query, user-query-content')) {
    throw Error('未找到这张图片的 Gemini 查看器入口。');
  }
  const viewers = '[role="dialog"], .cdk-overlay-pane, image-viewer, image-viewer-dialog';
  const available = element => !!element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden';
  const existing = new Set([...document.querySelectorAll(viewers)].filter(available));
  const route = location.href;
  if (trigger.matches('button[type="submit"], [disabled], [aria-disabled="true"]')) {
    throw Error('Gemini 图片查看器不可用。');
  }

  const closeSelector = 'button[aria-label="关闭"], button[aria-label="Close"], button[aria-label="关闭图片"], button[aria-label="Close image viewer"], button[data-test-id="close-button"], button[data-testid="close-button"]';
  const opened = () => [...document.querySelectorAll(viewers)].filter(node => !existing.has(node) && available(node));
  const resourceSelector = 'img:not([aria-hidden="true"]), a[download]';
  let failure;
  try {
    trigger.click();
    for (let i=0; i<15; i++) {
      await new Promise(resolve => setTimeout(resolve,100));
      if (location.href !== route) throw Error('对话已切换。');
      const resources = opened().flatMap(dialog => [...dialog.querySelectorAll(resourceSelector)]);
      for (const resource of resources) {
        const url = resource instanceof HTMLImageElement ? resource.currentSrc || resource.src : resource.href;
        if (!url || attempted.has(url)) continue;
        attempted.add(url);
        try {
          return await readStashAsset({...item,url,preview:resource instanceof HTMLImageElement},remaining,
            AbortSignal.timeout(5000),request);
        } catch (error) {
          if (error.message.includes('容量')) throw error;
          failure = error;
        }
        if (attempted.size >= 10) break;
      }
      if (attempted.size >= 10) break;
    }
    throw Error(failure ? '查看器资源读取失败：' + failure.message : 'Gemini 查看器未提供不同的可读图片地址。');
  } finally {
    if (location.href === route) {
      const close = opened().flatMap(dialog => [...dialog.querySelectorAll(closeSelector)]).find(available);
      close?.click();
    }
  }
}
