const MD_KEY = 'quickInsertMarkdownCopies';

function validMarkdownName(name) {
  return typeof name === 'string' && /^[^<>:"/\\|?*\u0000-\u001f]{1,240}\.md$/i.test(name);
}

function updateMarkdown(rows, {type, id, name, data}) {
  const record = rows.find(row => row.id === id);
  if (type === 'mdDelete') {
    if (!record) throw Error('这份文件副本已不存在。');
    rows.splice(rows.indexOf(record), 1);
    return;
  }
  if (!validMarkdownName(name)) throw Error('请输入有效的 .md 文件名。');
  const sameName = rows.find(row => row.name.toLowerCase() === name.toLowerCase());
  if (type === 'mdRename') {
    if (!record) throw Error('这份文件副本已不存在。');
    if (sameName && sameName !== record) throw Error('这个文件名已存在。');
    record.name = name;
    return;
  }
  if (typeof data !== 'string' || data.length > 1398104) throw Error('每份文件最多 1 MB。');
  const size = atob(data).length;
  if (size > 1048576) throw Error('每份文件最多 1 MB。');
  if (type === 'mdUpdate') {
    if (!record) throw Error('这份文件副本已不存在。');
    Object.assign(record, {data, size});
    return;
  }
  if (sameName && sameName.id !== id) throw Error('文件名已存在，请重新拖入确认替换。');
  if (record) Object.assign(record, {name, data, size});
  else rows.push({id:'md:' + crypto.randomUUID(), name, data, size, color:'default'});
}
