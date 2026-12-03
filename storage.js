importScripts('backup.js', 'md-storage.js', 'stash-bytes.js', 'stash-db.js', 'stash-storage.js');

const key = 'quickInsert';
const siteOrigins = new Set(['https://gemini.google.com', 'https://chatgpt.com', 'https://www.doubao.com', 'https://doubao.com']);
let pending = Promise.resolve();

async function update({ type, id, body, insertMode, color, name, data, targetId, after, theme, panelAppearance, position, panelSize, globalMode, openingSection, backup, revision, overwrite, restoreTheme }) {
  const values = await chrome.storage.local.get([key, MD_KEY]);
  const state = values[key] ?? { phrases: [], theme: 'dark', position: null };
  // Materialize old defaults in memory. The next successful write saves them atomically.
  for (const row of state.phrases) {
    if (!INSERT_MODES.includes(row.insertMode)) row.insertMode = 'cursor';
    if (!isCardColor(row.color)) row.color = 'default';
  }
  if (!state.colorOrder) {
    useLegacyDisplayOrder(state.phrases);
    state.colorOrder = true;
  }
  if (!GLOBAL_MODES.includes(state.globalMode)) state.globalMode = 'default';
  const files = (values[MD_KEY] ?? []).map(file => ({
    ...file, id: file.id ?? 'md:' + file.name.toLowerCase(), color: isCardColor(file.color) ? file.color : 'default'
  }));
  const syncOrder = () => {
    const ids = [...files.map(file => file.id), ...state.phrases.map(row => row.id)];
    const available = new Set(ids);
    state.cardOrder = [...(state.cardOrder ?? []).filter(id => available.delete(id)), ...ids.filter(id => available.has(id))];
  };
  syncOrder();
  const publicState = () => ({...state, files: files.map(({id, name, size, color}) => ({id, name, size, color}))});
  const file = files.find(item => item.id === id);
  if (type === 'mdRead') {
    if (!file) throw Error('这份文件副本已不存在。');
    return {file};
  }
  if (type === 'read') return publicState();
  if (type === 'previewImport') {
    const data = validateBackup(backup);
    const existing = new Set(state.phrases.map(row => row.id));
    const duplicates = data.phrases.filter(row => existing.has(row.id)).map(row => row.id);
    return { ...publicState(), importPreview: { duplicates, revision: await backupRevision(state) } };
  }
  const rows = state.phrases;
  const index = rows.findIndex(row => row.id === id);
  const row = rows[index];
  const now = new Date().toISOString();

  if (['add', 'edit'].includes(type) &&
      (typeof body !== 'string' || !body.trim() || !INSERT_MODES.includes(insertMode))) {
    throw Error('请输入正文并选择有效的默认插入位置。');
  }

  let filesChanged = false;
  switch (type) {
    case 'mdSave':
    case 'mdUpdate':
    case 'mdDelete':
    case 'mdRename':
      updateMarkdown(files, {type, id, name, data});
      filesChanged = true;
      break;
    case 'add':
      rows.push({ id: crypto.randomUUID(), body, insertMode, color: 'default', favorite: false, created: now, modified: now });
      break;
    case 'edit':
      if (!row) throw Error('这条常用语已被删除。');
      Object.assign(row, { body, insertMode, modified: now });
      break;
    case 'phraseMode':
      if (!row) throw Error('这条常用语已被删除。');
      if (!INSERT_MODES.includes(insertMode)) throw Error('插入位置无效。');
      Object.assign(row, { insertMode, modified: now });
      break;
    case 'delete':
      if (row) rows.splice(index, 1);
      break;
    case 'color':
      if (!row && !file) throw Error('这张卡片已被删除。');
      if (!isCardColor(color)) throw Error('卡片颜色无效。');
      if (file) {
        file.color = color;
        filesChanged = true;
      } else Object.assign(row, { color, modified: now });
      break;
    case 'move': {
      const order = state.cardOrder;
      const from = order.indexOf(id);
      if (id === targetId || from < 0 || !order.includes(targetId)) break;
      order.splice(from, 1);
      order.splice(order.indexOf(targetId) + Number(after === true), 0, id);
      break;
    }
    case 'openingSection':
      if (!['both','common','stash'].includes(openingSection)) throw Error('打开时显示的板块无效。');
      state.openingSection = openingSection;
      break;
    case 'resetLayout':
      state.position = null;
      delete state.panelSize;
      for (const section of Object.values(state.panelAppearance ?? {})) {
        delete section.height;
        delete section.split;
      }
      break;
    case 'globalMode':
      if (!GLOBAL_MODES.includes(globalMode)) throw Error('插入位置无效。');
      state.globalMode = globalMode;
      break;
    case 'panelSize':
      if (!panelSize || !Number.isFinite(panelSize.width) || !Number.isFinite(panelSize.height) ||
          panelSize.width <= 0 || panelSize.height <= 0) throw Error('面板尺寸无效。');
      state.panelSize = panelSize;
      break;
    case 'import': {
      const data = validateBackup(backup);
      if (await backupRevision(state) !== revision) {
        throw Error('预览后本地数据发生了变化，请重新选择备份文件并确认。');
      }
      mergeBackup(state, data, overwrite === true, restoreTheme === true);
      break;
    }
    case 'panelAppearance': {
      const {target, color, height, split} = panelAppearance ?? {};
      if (!['all','stash','common'].includes(target)) throw Error('面板设置无效。');
      if (color !== undefined && !["default","blue","green","violet","rose","amber"].includes(color)) throw Error('配色无效。');
      if (height !== undefined && (!['stash','common'].includes(target) || ![0,96,144,192,240].includes(height))) {
        throw Error('面板高度无效。');
      }
      if (split !== undefined && (target !== 'stash' || !Number.isInteger(split) || split < 0 || split > 4000)) {
        throw Error('分隔位置无效。');
      }
      const appearance = state.panelAppearance ??= {};
      for (const section of target === 'all' ? ['all','stash','common'] : [target]) {
        appearance[section] ??= {};
        if (color !== undefined) appearance[section].color = color;
        if (height !== undefined) appearance[section].height = height;
        if (split !== undefined) appearance[section].split = split;
      }
      break;
    }
    case 'theme':
      state.theme = theme;
      break;
    case 'position':
      state.position = position;
      break;
    default:
      throw Error('无法识别此操作。');
  }

  syncOrder();
  const ranks = new Map(state.cardOrder.map((id,index) => [id,index]));
  rows.sort((a,b) => ranks.get(a.id) - ranks.get(b.id));
  rows.forEach((phrase, order) => { phrase.order = order; });
  const writes = {[key]: state};
  if (filesChanged) writes[MD_KEY] = files;
  await chrome.storage.local.set(writes);
  return publicState();
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id ||
      !siteOrigins.has(sender.origin) ||
      message?.channel !== key) return;

  const operation = pending.then(() => update(message));
  pending = operation.catch(() => {});
  operation.then(state => sendResponse({ state }), error => sendResponse({ error: error.message }));
  return true;
});