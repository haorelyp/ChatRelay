function bindBackupView(root, request) {
  const find = id => root.getElementById(id);
  const fileInput = find('backup-file');
  const dialog = find('backup-dialog');
  const notice = find('backup-status');
  const policy = find('backup-policy');
  const confirm = find('backup-confirm');
  const cancel = find('backup-cancel');
  const restoreTheme = find('backup-theme');
  const openFile = find('backup-open');
  let preview;
  let importing = false;

  function show(message, target = notice) {
    target.textContent = message;
    target.hidden = !message;
  }

  find('backup-download').onclick = async () => {
    try {
      const { phrases, theme } = await request('read');
      const data = validateBackup({ format: BACKUP_FORMAT, version: BACKUP_VERSION, theme, phrases });
      const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const date = new Intl.DateTimeFormat('sv-SE', {
        year: 'numeric', month: '2-digit', day: '2-digit'
      }).format(new Date());
      anchor.download = 'ChatRelay_Backup_' + date + '.json';
      anchor.href = url;
      root.append(anchor);
      try {
        anchor.click();
      } finally {
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
      show('已请求下载备份。可在 Edge 下载记录中查看文件。');
    } catch (error) {
      show('无法导出备份。' + error.message);
    }
  };

  function renderPreview() {
    const { backup, duplicates } = preview;
    const overwrite = policy.value === 'overwrite';
    const added = backup.phrases.length - duplicates.size;
    const replaced = overwrite ? duplicates.size : 0;
    const skipped = overwrite ? 0 : duplicates.size;
    find('backup-counts').textContent = '新增 ' + added + ' 条 · 覆盖 ' + replaced + ' 条 · 跳过 ' + skipped + ' 条';
    const list = find('backup-list');
    list.replaceChildren();
    for (const row of backup.phrases) {
      const item = document.createElement('li');
      const heading = document.createElement('strong');
      const action = !duplicates.has(row.id) ? '新增' : overwrite ? '覆盖' : '跳过';
      heading.textContent = action + ' · ' + ({ cursor: '光标处', start: '开头', end: '结尾' })[row.insertMode];
      const body = document.createElement('p');
      body.textContent = row.body;
      item.append(heading, body);
      list.append(item);
    }
  }

  openFile.onclick = () => fileInput.click();
  fileInput.onchange = async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    openFile.disabled = true;
    show('');
    try {
      let data;
      try {
        data = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
      } catch (error) {
        if (error instanceof SyntaxError) throw Error('文件不是有效的 JSON。');
        throw error;
      }
      const backup = validateBackup(data);
      const { importPreview } = await request('previewImport', { backup });
      preview = { backup, duplicates: new Set(importPreview.duplicates), revision: importPreview.revision };
      policy.value = 'skip';
      policy.disabled = !preview.duplicates.size;
      restoreTheme.checked = true;
      find('backup-theme-label').textContent = '恢复主题（' + (backup.theme === 'dark' ? '深色' : '浅色') + '）';
      show('', find('backup-error'));
      renderPreview();
      dialog.showModal();
    } catch (error) {
      show('无法导入备份。' + error.message);
    } finally {
      openFile.disabled = false;
    }
  };

  policy.onchange = renderPreview;
  cancel.onclick = () => dialog.close();
  dialog.addEventListener('cancel', event => { if (importing) event.preventDefault(); });
  dialog.addEventListener('close', () => { preview = undefined; find('backup-list').replaceChildren(); });
  confirm.onclick = async () => {
    if (!preview || importing) return;
    importing = true;
    const { backup, revision } = preview;
    const overwrite = policy.value === 'overwrite';
    const restore = restoreTheme.checked;
    confirm.disabled = cancel.disabled = policy.disabled = restoreTheme.disabled = true;
    try {
      await request('import', { backup, revision, overwrite, restoreTheme: restore });
      show('备份导入完成。');
      dialog.close();
    } catch (error) {
      show('导入失败。' + error.message, find('backup-error'));
    } finally {
      importing = false;
      confirm.disabled = cancel.disabled = restoreTheme.disabled = false;
      policy.disabled = !preview?.duplicates.size;
    }
  };
}
