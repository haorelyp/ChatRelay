const STASH_KEY = 'quickInsertSessionStash';
const STASH_SESSION = 'quickInsertStashActive';
let stashQueue = Promise.resolve();

function stashSize(items) {
  return items.reduce((total,item) => total + (item.failure ? 0 : item.size ?? 0),0);
}

async function saveStashItem(current,index,item) {
  const {data,...metadata} = item;
  const items = [...current.items];
  items[index] = {...metadata, assetIndex:index};
  if (stashSize(items) > STASH_ATTACHMENT_LIMIT) throw Error('附件合计超过 50 MB 暂存容量。');
  await storeStashAsset(current.id,index,item);
  await chrome.storage.session.set({[STASH_KEY]:{id:current.id,items}});
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.channel !== STASH_KEY || sender.id !== chrome.runtime.id ||
      sender.frameId !== 0 || !siteOrigins.has(sender.origin)) return;
  if (message.type === 'googleImage' && sender.origin === 'https://gemini.google.com') {
    fetchGeminiStashImage(message.url, message.limit).then(value => reply({value}), error => reply({error:error.message}));
    return true;
  }
  if (message.type === 'doubaoAsset' && /^https:\/\/(?:www\.)?doubao\.com$/.test(sender.origin)) {
    fetchDoubaoAsset(message.url,message.limit,message.image)
      .then(value => reply({value}), error => reply({error:error.message}));
    return true;
  }
  const job = stashQueue.then(async () => {
    const state = await chrome.storage.session.get([STASH_KEY,STASH_SESSION]);
    const current = state[STASH_KEY];
    if (!state[STASH_SESSION]) {
      await deleteStashAssets();
      await chrome.storage.session.set({[STASH_SESSION]:true});
    }
    if (message.type === 'stageAsset') {
      if (!/^[a-f0-9-]{36}$/i.test(message.id) || message.id === current?.id ||
          !Number.isInteger(message.index) || message.index < 0 || message.index >= 40) throw Error('附件索引无效。');
      await storeStashAsset(message.id,message.index,message.asset);
      return;
    }
    if (message.type === 'discardAssets') {
      if (typeof message.id === 'string' && message.id !== current?.id) await deleteStashAssets(message.id);
      return;
    }
    if (message.type === 'readAsset') {
      const item = current?.items[message.index];
      if (!current || current.id !== message.id || item?.assetIndex !== message.index ||
          !Number.isInteger(message.index)) throw Error('暂存附件已变化，请重新选择。');
      return readStashAssetData(current.id,message.index);
    }
    if (message.type === 'read') return current;
    if (message.type === 'useLocalImage') {
      const index = message.index;
      const item = current?.items[index];
      if (!Number.isInteger(index) || current?.id !== message.id || item?.kind !== 'image' || !item.failure) {
        throw Error('暂存的图片已变化，请重新选择。');
      }
      const {data,size,name} = message;
      if (typeof data !== 'string' || data.length > Math.ceil(STASH_ATTACHMENT_LIMIT / 3) * 4 || !Number.isSafeInteger(size) ||
          size < 1 || size > STASH_ATTACHMENT_LIMIT || typeof name !== 'string' || /[\\/\u0000-\u001f]/.test(name)) {
        throw Error('本地图片不可用或超过容量。');
      }
      const mime = identifyStashImage(data);
      if (!mime || atob(data).length !== size) throw Error('无法识别本地图片格式。');
      const stem = name.replace(/\.[^.]+$/,'').slice(0,200) || '图片';
      await saveStashItem(current,index,{kind:'image',name:stem+'.'+STASH_IMAGE_EXTENSIONS[mime],mime,data,size,manual:true});
      await notifyStashTabs();
      return;
    }
    if (message.type === 'useSavedMarkdown') {
      const index = message.index;
      const item = current?.items[index];
      if (current?.id !== message.id || !item?.failure || item.kind !== 'file' || !/\.md$/i.test(item.name)) {
        throw Error('没有可补齐的 Markdown 附件。');
      }
      const files = (await chrome.storage.local.get(MD_KEY))[MD_KEY] ?? [];
      const copy = findSavedMarkdown(files,item.name);
      if (!copy) throw Error('没有找到可匹配的 MD 卡片。请先把对应的本地文件拖入常用语面板。');
      await saveStashItem(current,index,{kind:'file',name:item.name,mime:'text/markdown',data:copy.data,
        size:copy.size,savedCopy:true,savedCopyName:copy.name});
      await notifyStashTabs();
      return {name:copy.name};
    }
    if (message.type === 'clear') {
      await chrome.storage.session.remove(STASH_KEY);
      if (current) await deleteStashAssets(current.id).catch(() => {});
      await notifyStashTabs();
      return;
    }
    if (message.type === 'replace') {
      if (!/^[a-f0-9-]{36}$/i.test(message.id) || message.id === current?.id ||
          !Array.isArray(message.items) || message.items.length > 40 ||
          !message.items.some(item => item?.text || Number.isInteger(item?.assetIndex) ||
            item?.kind === 'image' || /\.md$/i.test(item?.name ?? '')) ||
          stashSize(message.items) > STASH_ATTACHMENT_LIMIT || JSON.stringify(message.items).length > 8_000_000) {
        throw Error('暂存内容不可用或超过容量。');
      }
      const items = await fillSavedMarkdown(message.id,message.items);
      await chrome.storage.session.set({[STASH_KEY]: {id:message.id,items}});
      if (current) await deleteStashAssets(current.id).catch(() => {});
      await notifyStashTabs();
      return;
    }
    throw Error('未知的暂存操作。');
  });
  stashQueue = job.catch(() => {});
  job.then(value => reply({value}), error => reply({error:error.message}));
  return true;
});

async function notifyStashTabs() {
  // Only a revision signal is shared. Attachment data stays in extension storage.
  await chrome.storage.local.set({quickInsertStashRevision:crypto.randomUUID()}).catch(() => {});
}

async function fillSavedMarkdown(id,items) {
  if (!Array.isArray(items)) return items;
  const matches = item => item?.kind === 'file' && item.failure && /\.md$/i.test(item.name);
  if (!items.some(matches)) return items;
  const copies = (await chrome.storage.local.get(MD_KEY))[MD_KEY] ?? [];
  let budget = STASH_ATTACHMENT_LIMIT - stashSize(items);
  const result = [...items];
  for (const [index,item] of items.entries()) {
    if (!matches(item)) continue;
    const copy = findSavedMarkdown(copies,item.name);
    if (!copy || copy.size > budget) continue;
    const asset = {kind:'file',name:item.name,mime:'text/markdown',size:copy.size,
      savedCopy:true,savedCopyName:copy.name,assetIndex:index};
    await storeStashAsset(id,index,{...asset,data:copy.data});
    budget -= copy.size;
    result[index] = asset;
  }
  return result;
}

function markdownNameWithoutTimestamp(name) {
  const normalized = name.toLowerCase();
  const base = normalized.replace(/\s*[（(]\d{8}-\d{6}[）)](?:\s*[（(]\d+[）)])*(?=\.md$)/u, '');
  return base === normalized || base === '.md' ? null : base;
}

function findSavedMarkdown(copies, name) {
  const normalized = name.toLowerCase();
  const exact = copies.find(file => file.name.toLowerCase() === normalized);
  if (exact) return exact;
  const baseName = markdownNameWithoutTimestamp(name);
  if (!baseName) return null;
  const matches = copies.filter(file => file.name.toLowerCase() === baseName);
  return matches.length === 1 ? matches[0] : null;
}
