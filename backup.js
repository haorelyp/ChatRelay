const BACKUP_FORMAT = 'GeminiQuickInsert';
const BACKUP_VERSION = 3;
const CARD_COLORS = Object.freeze({
  default: '默认', black: '黑色', white: '白色', red: '红色', orange: '橙色', yellow: '黄色',
  green: '绿色', cyan: '青色', blue: '蓝色', purple: '紫色', brown: '棕色'
});
const isCardColor = color => typeof color === 'string' && Object.hasOwn(CARD_COLORS, color);
const INSERT_MODES = ['cursor', 'start', 'end'];
const GLOBAL_MODES = ['default', ...INSERT_MODES];

function validateBackup(data) {
  if (data?.format !== BACKUP_FORMAT || !Array.isArray(data.phrases) ||
      !['dark', 'light'].includes(data.theme)) {
    throw Error('文件结构不正确，请选择 ChatRelay 或 GeminiQuickInsert 导出的备份。');
  }
  if (![1, 2, BACKUP_VERSION].includes(data.version)) throw Error('此备份格式版本不受支持。');

  const ids = new Set();
  const orders = new Set();
  const validDate = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
  const phrases = data.phrases.map((row, index) => {
    if (!row || typeof row.id !== 'string' || !row.id.trim() || row.id.length > 128 ||
        typeof row.body !== 'string' || !row.body.trim() ||
        typeof row.favorite !== 'boolean' || !validDate(row.created) || !validDate(row.modified) ||
        (data.version >= 2 && !INSERT_MODES.includes(row.insertMode)) ||
        (data.version === BACKUP_VERSION && !isCardColor(row.color)) ||
        !Number.isSafeInteger(row.order) || row.order < 0) {
      throw Error('备份中的第 ' + (index + 1) + ' 条常用语格式不正确。');
    }
    if (ids.has(row.id)) throw Error('备份文件内含重复记录 ID，无法确认应恢复哪一条。');
    if (orders.has(row.order)) throw Error('备份文件内含重复排序值。');
    ids.add(row.id);
    orders.add(row.order);
    const { id, body, favorite, created, modified, order } = row;
    const insertMode = data.version === 1 ? 'cursor' : row.insertMode;
    const color = data.version === BACKUP_VERSION ? row.color : 'default';
    return { id, body, favorite, insertMode, color, created, modified, order };
  });
  if (data.version < BACKUP_VERSION) useLegacyDisplayOrder(phrases);
  else phrases.sort((a, b) => a.order - b.order);
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, theme: data.theme, phrases };
}

function useLegacyDisplayOrder(phrases) {
  phrases.sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || a.order - b.order);
  phrases.forEach((row, order) => { row.order = order; });
}

async function backupRevision(state) {
  const bytes = new TextEncoder().encode(JSON.stringify([state.phrases, state.theme]));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

function mergeBackup(state, data, overwrite, restoreTheme) {
  const rows = state.phrases;
  const indexes = new Map(rows.map((row, index) => [row.id, index]));
  for (const row of data.phrases) {
    const index = indexes.get(row.id);
    if (index === undefined) rows.push(row);
    else if (overwrite) rows[index] = { ...rows[index], ...row };
  }
  if (restoreTheme) state.theme = data.theme;
}
