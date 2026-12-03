function bindMessageStash(root, site, insertPhrase) {
  const library = root.getElementById('library');
  const section = document.createElement('details');
  section.className = 'message-stash';
  section.open = true;
  section.innerHTML = `<summary>跨站复制 <span class="stash-count"></span> <button type="button" class="stash-help" title="跨站复制说明" aria-label="跨站复制说明" aria-controls="stash-help-content" aria-expanded="false">?</button></summary>
    <div class="stash-controls"><button type="button" class="stash-pick">选择要复制的消息</button><button type="button" class="stash-clear-draft">清空输入框和附件</button></div>
    <div class="stash-items" hidden></div>
    <p class="stash-status" role="status" hidden></p>
    <div class="stash-footer" hidden>
      <button type="button" class="stash-add primary" disabled>添加到当前对话框</button>
      <button type="button" class="stash-clear" disabled>清空已复制内容</button>
    </div>`;
  const panel = root.getElementById('panel');
  const common = document.createElement('div');
  common.className = 'common-section';
  const heading = panel.querySelector('header');
  const toolbar = document.createElement('header');
  toolbar.className = 'shared-panel-toolbar';
  const title = document.createElement('strong');
  title.textContent = 'ChatRelay ' + chrome.runtime.getManifest().version;
  toolbar.append(title, heading.querySelector('.spacer'), root.getElementById('settings'),root.getElementById('close'));
  const settings = document.createElement('div');
  settings.className = 'shared-settings';
  settings.append(toolbar,root.getElementById('preferences'));
  common.append(heading,root.getElementById('status'),library);
  const divider = document.createElement('button');
  divider.type = 'button';
  divider.className = 'stash-divider';
  divider.title = '上下拖动调整跨站复制和常用语的分界';
  divider.setAttribute('aria-label', divider.title);
  panel.prepend(settings,section,divider,common);
  const find = selector => section.querySelector(selector);
  const pick = find('.stash-pick');
  const add = find('.stash-add');
  const clear = find('.stash-clear');
  const list = find('.stash-items');
  const status = find('.stash-status');
  const help = find('.stash-help');
  const helpBox = document.createElement('div');
  helpBox.id = 'stash-help-content';
  helpBox.className = 'stash-help-content';
  helpBox.hidden = true;
  helpBox.textContent = '1. 点「选择要复制的消息」，再点网页里的用户消息。\n2. 打开目标对话，勾选要带过去的文字、图片和文件。\n3. 点「添加到当前对话框」，检查草稿后手动发送。';
  panel.append(helpBox);
  help.onclick = event => {
    event.preventDefault();
    helpBox.hidden = !helpBox.hidden;
    help.setAttribute('aria-expanded',String(!helpBox.hidden));
  };
  panel.addEventListener('click',event => {
    if (event.target.closest('.stash-help, #stash-help-content') || helpBox.hidden) return;
    helpBox.hidden = true;
    help.setAttribute('aria-expanded','false');
  });
  panel.addEventListener('keydown',event => {
    if (event.key === 'Escape' && !helpBox.hidden) {
      helpBox.hidden = true;
      help.setAttribute('aria-expanded','false');
      help.focus();
    }
  });
  const isDoubao = site === '豆包';
  const adapter = isDoubao ? doubao : messageStashAdapter(site);
  const outline = document.createElement('div');
  outline.className = 'stash-group-outline';
  outline.hidden = true;
  outline.setAttribute('aria-hidden','true');
  root.append(outline);
  const labels = {text:'文字', image:'图片', file:'文件'};
  let stash;
  let selection;
  let busy = false;
  let adding = false;
  const addQueue = [];
  let readEpoch = 0;
  let refreshPending = false;
  const thumbUrls = new Map();
  let thumbObserver;
  const checked = new Set();
  async function request(type, fields) {
    const response = await chrome.runtime.sendMessage({channel:'quickInsertSessionStash', type, ...fields});
    if (!response || response.error) throw Error(response?.error ?? '请刷新网页后重试。');
    return response.value;
  }
  function announce(message) {
    status.textContent = message;
    status.hidden = !message;
  }
  function paintButtons() {
    pick.disabled = busy;
    find('.stash-clear-draft').disabled = busy || !!selection;
    add.disabled = (busy && !adding) || !!selection || !checked.size;
    add.textContent = '添加到当前对话框';
    add.title = !checked.size ? '请先勾选可添加的内容' : adding ? '再次点击将排队追加' : '';
    clear.disabled = busy || !!selection || !stash;
  }
  function render() {
    thumbObserver?.disconnect();
    thumbObserver = new IntersectionObserver((entries,observer) => {
      if (observer !== thumbObserver || !stash) return;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const img = entry.target;
        thumbObserver.unobserve(img);
        const index = Number(img.dataset.assetIndex);
        const id = stash.id;
        const item = stash.items[index];
        void thumbnail(item,id,img);
      }
    });
    list.replaceChildren();
    const items = stash?.items ?? [];
    find('.stash-count').textContent = items.length
      ? Object.keys(labels).map(kind => labels[kind] + ' ' + items.filter(item => item.kind === kind).length).join(' · ')
      : '暂无内容';
    list.hidden = !items.length;
    clear.hidden = !items.length;
    find('.stash-footer').hidden = !items.length;
    if (items.length) {
      const all = document.createElement('label');
      const checkAll = document.createElement('input');
      checkAll.type = 'checkbox';
      const count = items.filter(item => !item.failure).length;
      checkAll.disabled = !count;
      checkAll.checked = count > 0 && checked.size === count;
      checkAll.indeterminate = checked.size > 0 && checked.size < count;
      checkAll.onchange = () => {
        checked.clear();
        if (checkAll.checked) items.forEach((item,index) => { if (!item.failure) checked.add(index); });
        render();
      };
      all.append(checkAll,'全选');
      list.append(all);
      items.forEach((item,index) => {
        const row = document.createElement('div');
        row.className = 'stash-item';
        const label = document.createElement('label');
        const check = document.createElement('input');
        check.type = 'checkbox';
        check.checked = checked.has(index);
        check.disabled = !!item.failure;
        check.onchange = () => {
          if (check.checked) checked.add(index);
          else checked.delete(index);
          checkAll.checked = checked.size === count;
          checkAll.indeterminate = checked.size > 0 && checked.size < count;
          paintButtons();
        };
        label.append(check, labels[item.kind] + (item.name ? ' · ' + item.name : ''));
        row.append(label);
        if (item.failure) {
          const error = document.createElement('small');
          error.textContent = item.failure;
          row.append(error);
          if (item.kind === 'image') {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = 'image/*,.jfif,.jijf';
            input.hidden = true;
            const useLocal = document.createElement('button');
            useLocal.type = 'button';
            useLocal.className = 'stash-use-copy';
            useLocal.textContent = '选择本地原图';
            useLocal.onclick = () => input.click();
            const id = stash.id;
            input.onchange = () => {
              const file = input.files[0];
              input.value = '';
              if (!file) return;
              void run(async () => {
                if (file.size > STASH_ATTACHMENT_LIMIT) throw Error('图片超过暂存容量。');
                const asset = await readStashResponse(new Response(file),STASH_ATTACHMENT_LIMIT,true);
                await request('useLocalImage',{id,index,name:file.name,...asset});
                if (stash?.id === id) checked.add(index);
                await refresh();
                announce('已补入并勾选本地原图。');
              });
            };
            row.append(useLocal,input);
          }
          if (item.kind === 'file' && /\.md$/i.test(item.name)) {
            const useCopy = document.createElement('button');
            useCopy.type = 'button';
            useCopy.className = 'stash-use-copy';
            useCopy.textContent = '从本地 MD 卡片补齐';
            useCopy.title = '可匹配文件名末尾带日期时间的附件，使用卡片当前保存的版本';
            useCopy.onclick = () => run(async () => {
              const copy = await request('useSavedMarkdown',{id:stash.id,index});
              checked.add(index);
              await refresh();
              announce('已补入本地卡片「' + copy.name + '」的当前副本。');
            });
            row.append(useCopy);
          }
        } else if (item.kind === 'text') {
          const details = document.createElement('details');
          const title = document.createElement('summary');
          title.textContent = item.text.slice(0,70);
          details.ontoggle = () => { title.textContent = details.open ? '收起正文' : item.text.slice(0,70); };
          const body = document.createElement('div');
          body.textContent = item.text;
          details.append(title,body);
          row.append(details);
        } else if (item.kind === 'image' && /^image\/(png|jpeg|webp|gif|avif|bmp)$/.test(item.mime)) {
          const img = document.createElement('img');
          img.alt = item.name;
          img.dataset.assetIndex = String(index);
          img.width = 48;
          img.height = 48;
          row.append(img);
          if (thumbUrls.has(index)) img.src = thumbUrls.get(index);
          else thumbObserver.observe(img);
          if (item.preview || item.manual) {
            const note = document.createElement('small');
            note.textContent = item.manual ? '来自手动选择的图片' : '网页预览版本';
            row.append(note);
          }
        } else {
          const meta = document.createElement('small');
          meta.textContent = item.savedCopy ? '来自本地卡片' + (item.savedCopyName ? ' · ' + item.savedCopyName : '') : item.mime;
          row.append(meta);
        }
        list.append(row);
      });
    }
    paintButtons();
  }
  async function thumbnail(item,id,img) {
    try {
      const file = await toFile(item,id);
      if (stash?.id !== id || !img.isConnected) return;
      if (!thumbUrls.has(item.assetIndex)) thumbUrls.set(item.assetIndex,URL.createObjectURL(file));
      img.src = thumbUrls.get(item.assetIndex);
    } catch {
      if (img.isConnected) img.alt = '预览无法读取：' + item.name;
    }
  }
  async function toFile(item,id) {
    const data = await request('readAsset',{id,index:item.assetIndex});
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    return new File([bytes],item.name,{type:item.mime});
  }
  async function refresh() {
    const epoch = ++readEpoch;
    const next = await request('read');
    if (epoch !== readEpoch) return;
    if (next?.id !== stash?.id) {
      for (const url of thumbUrls.values()) URL.revokeObjectURL(url);
      thumbUrls.clear();
      checked.clear();
      next?.items.forEach((item,index) => { if (!item.failure) checked.add(index); });
    }
    stash = next;
    render();
  }
  async function run(task) {
    if (busy) return;
    busy = true;
    paintButtons();
    try { await task(); }
    catch(error) { announce(error.message); }
    finally {
      busy = false;
      paintButtons();
      if (refreshPending) {
        refreshPending = false;
        refresh().catch(error => announce(error.message));
      }
    }
  }

  function stop() {
    if (!selection) return;
    selection.abort();
    selection = undefined;
    pick.textContent = '选择要复制的消息';
    paintButtons();
  }
  pick.onclick = () => {
    if (selection) {
      stop();
      announce('');
      return;
    }
    const controller = new AbortController();
    const {signal} = controller;
    const route = location.href;
    selection = controller;
    pick.textContent = '退出选取';
    announce('点击用户消息的正文或图片来复制整条消息，按 Esc 退出。');
    paintButtons();
    const highlight = node => {
      outline.hidden = !node;
      if (node) Object.assign(outline.style,{
        left: Math.max(0,node.left) + 'px',
        top: Math.max(0,node.top) + 'px',
        width: Math.max(0,Math.min(innerWidth,node.right) - Math.max(0,node.left)) + 'px',
        height: Math.max(0,Math.min(innerHeight,node.bottom) - Math.max(0,node.top)) + 'px'
      });
    };
    const timer = setInterval(() => {
      if (location.href !== route || root.getElementById('panel').hidden || library.hidden) {
        stop();
        announce('');
      }
    },150);
    signal.addEventListener('abort',() => { clearInterval(timer); highlight(null); },{once:true});
    const pointedMessage = event => event.composedPath().includes(root.host) ? null : adapter.pick(event.target,event.clientX,event.clientY);
    document.addEventListener('pointermove',event => {
      highlight(pointedMessage(event));
    },{capture:true,signal});
    if (isDoubao) {
      window.addEventListener('scroll', () => highlight(null), {capture:true,signal});
      window.addEventListener('resize', () => highlight(null), {signal});
    }
    document.addEventListener('keydown',event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        stop();
        announce('');
      }
    },{capture:true,signal});
    function collect(message) {
      stop();
      void run(async () => {
        if (location.href !== route) return;
        const sourceItems = adapter.describe(message).slice(0,40);
        await request('clear');
        await refresh();
        announce('正在读取选中的消息…');
        const id = crypto.randomUUID();
        let committed = false;
        try {
          const items = [];
          let capacity = STASH_ATTACHMENT_LIMIT;
          for (const item of sourceItems) {
            if (location.href !== route) throw Error('对话已切换，停止复制。');
            if (item.failure || item.kind === 'text') {
              if (item.kind !== 'image' || (!item.image && !item.viewerTrigger)) {
                const {image, viewerTrigger, ...entry} = item;
                items.push(entry);
                continue;
              }
            }
            let asset;
            try {
              asset = await readStashCandidates(item,capacity,request);
            } catch(error) {
              items.push({kind:item.kind,name:item.name,failure: error.name === 'TimeoutError' ? '读取附件超时。' : error instanceof TypeError ? '读取阶段失败：浏览器未能取得资源。' : error.message});
            }
            if (asset) {
              const metadata = {...asset};
              delete metadata.data;
              const index = items.length;
              await request('stageAsset',{id,index,asset});
              capacity -= asset.size;
              items.push({...metadata,assetIndex:index});
            }
          }
          if (location.href !== route) throw Error('对话已切换，原暂存已保留。');
          const failures = items.filter(item => item.failure).length;
          if (!items.some(item => !item.failure || item.kind === 'image' || /\.md$/i.test(item.name ?? ''))) throw Error(failures ?
            items.find(item => item.failure).failure : '这条消息没有可收集的内容。');
          await request('replace',{id,items});
          committed = true;
          await refresh();
          const unavailable = stash.items.filter(item => item.failure).length;
          announce('已暂存 ' + (stash.items.length-unavailable) + ' 项' + (unavailable ? '，' + unavailable + ' 项需要补齐。' : '。'));
        } finally {
          if (!committed) await request('discardAssets',{id}).catch(() => {});
        }
      });
    }

    const targetMessage = event => event.composedPath().includes(root.host) ||
      location.href !== route || event.button !== 0 ? null : pointedMessage(event);
    if (isDoubao) {
      for (const type of ['pointerdown','pointerup','mousedown','mouseup']) {
        window.addEventListener(type,event => {
          if (!targetMessage(event)) return;
          event.stopImmediatePropagation();
        },{capture:true,signal});
      }
    }
    window.addEventListener('click',event => {
      const message = targetMessage(event);
      if (!message) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      collect(message);
    },{capture:true,signal});
  };
  find('.stash-clear-draft').onclick = () => run(async () => {
    const result = await insertPhrase.clearDraft();
    announce(result.remaining ? '草稿文字已清空，仍有附件未移除，请检查附件栏。' :
      '已清空草稿文字' + (result.removed ? '和 ' + result.removed + ' 个附件。' : result.verified ? '。' : '，未找到可识别的附件栏。'));
  });
  clear.onclick = () => run(async () => {
    await request('clear');
    await refresh();
    announce('');
  });
  add.onclick = () => {
    if (selection || busy && !adding) return;
    const id = stash?.id;
    const picked = stash?.items.filter((item,index) => checked.has(index) && !item.failure) ?? [];
    if (!picked.length) return;
    addQueue.push({route:location.href,id,picked});
    if (adding) return;
    adding = true;
    void run(async () => {
      try {
        while (addQueue.length) {
          const next = addQueue.shift();
          if (location.href !== next.route) throw Error('对话已切换，已停止排队添加。');
          if (refreshPending && (await request('read'))?.id !== next.id) {
            throw Error('已复制内容发生变化，已停止排队添加。');
          }
          if (location.href !== next.route) throw Error('对话已切换，已停止排队添加。');
          await appendSelection(next);
        }
      } finally {
        adding = false;
        addQueue.length = 0;
      }
    });
  };
  async function appendSelection({route,id,picked}) {
    const attach = attachmentAdapter(site);
    let appended = 0;
    let delivered = 0;
    const errors = [];
    const texts = picked.filter(item => item.kind === 'text');
    if (texts.length) {
      try {
        const error = insertPhrase(texts.map(item => item.text).join('\n'), 'end', true);
        if (error) throw Error(error);
        appended = texts.length;
      } catch (error) {
        errors.push(error.message);
      }
    }
    const assets = picked.filter(item => item.kind !== 'text');
    // Keep source order within each adjacent group of compatible attachments.
    const batches = [];
    for (const asset of assets) {
      const previous = batches.at(-1);
      if (previous && !isDoubao && previous[0].kind === asset.kind) previous.push(asset);
      else batches.push([asset]);
    }
    for (let index = 0; index < batches.length; index++) {
      const batch = batches[index];
      if (location.href !== route) {
        errors.push('对话已切换，停止添加。');
        break;
      }
      try {
        const files = [];
        for (const item of batch) files.push(await toFile(item,id));
        if (location.href !== route) throw Error('对话已切换，停止添加。');
        await attach(files);
        delivered += batch.length;
      } catch(error) {
        if (error.geminiSplitAttachments) batches.splice(index + 1,0,...batch.map(item => [item]));
        else errors.push('附件交接：' + error.message);
      }
    }
    render();
    const failed = picked.length - appended - delivered;
    announce('已追加文字 ' + appended + ' 项；已交给网站处理附件 ' + delivered + ' 项。' +
      (delivered ? '请在附件栏确认上传结果。' : '') +
      (failed ? '未确认或失败 ' + failed + ' 项。' : '') + (errors.length ? errors.join(' ') : ''));
  }
  function refreshStash() {
    if (busy) refreshPending = true;
    else refresh().catch(error => announce(error.message));
  }
  chrome.storage.onChanged.addListener((changes,area) => {
    if (area !== 'local' || !changes.quickInsertStashRevision) return;
    if (selection) {
      stop();
      announce('');
    }
    refreshStash();
  });
  document.addEventListener('visibilitychange',() => {
    if (document.visibilityState === 'visible') refreshStash();
  });
  window.addEventListener('pageshow',refreshStash);
  new MutationObserver(() => {
    if (!panel.hidden) refreshStash();
  }).observe(panel,{attributes:true,attributeFilter:['hidden']});
  refreshStash();
}
