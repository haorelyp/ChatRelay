function fileInputAccepts(input, file) {
  if (!input.accept) return true;
  const name = file.name.toLowerCase();
  const mime = file.type.toLowerCase();
  return input.accept.toLowerCase().split(',').some(value => {
    const type = value.trim();
    if (type.startsWith('.')) return name.endsWith(type);
    if (type === '*/*' || type === 'application/octet-stream') return true;
    if (type.endsWith('/*')) return mime.startsWith(type.slice(0,-1));
    return !!mime && mime === type;
  });
}

function attachmentInputPlan(inputs, files) {
  const candidates = inputs.filter(input => !input.files.length && (input.multiple || files.length === 1));
  const exact = candidates.find(input => files.every(file => fileInputAccepts(input,file)));
  if (exact) return {input:exact, files};
  const png = new File([], 'image.png', {type:'image/png'});
  const input = candidates.find(input => files.every(file =>
    fileInputAccepts(input,file) || file.type.startsWith('image/') && fileInputAccepts(input,png)));
  if (input) return {input, files};
  // Callers still report a busy native input rather than handing the same file to another mechanism.
  const busy = inputs.find(input => (input.multiple || files.length === 1) &&
    files.every(file => fileInputAccepts(input,file)));
  return busy ? {input:busy, files} : null;
}

async function compatibleAttachmentFiles(files, input) {
  return Promise.all(files.map(file => {
    if (input ? fileInputAccepts(input,file) : !file.type.startsWith('image/') ||
        /^image\/(?:jpeg|png|gif)$/.test(file.type)) return file;
    return attachmentPng(file);
  }));
}

async function attachmentPng(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    if (bitmap.width * bitmap.height > 32_000_000) throw Error('图片像素过大，无法转换。');
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext('2d').drawImage(bitmap,0,0);
    const blob = await canvas.convertToBlob({type:'image/png'});
    if (blob.size > 20_000_000) throw Error('转换后的 PNG 超过 20 MB。');
    return new File([blob],file.name.replace(/\.[^.]+$/,'') + '.png',{type:'image/png'});
  } catch (error) {
    throw Error('无法将「' + file.name + '」转换为兼容图片：' + error.message);
  } finally {
    bitmap?.close();
  }
}

async function markdownBytes(file) {
  if (!/\.md$/i.test(file.name)) throw Error('请选择 .md 文件。');
  if (file.size > 1048576) throw Error('每份文件最多 1 MB。');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const parts = [];
  for (let i = 0; i < bytes.length; i += 8192) parts.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  return btoa(parts.join(''));
}

function bindMarkdownDrops(panel, request, save, show, reveal) {
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.id = 'md-update-file';
  picker.accept = '.md';
  picker.hidden = true;
  panel.append(picker);
  let updateId;
  picker.onchange = async () => {
    const id = updateId;
    const file = picker.files[0];
    picker.value = '';
    if (!id || !file) return;
    try {
      const data = await markdownBytes(file);
      await save('mdUpdate', {id, name:file.name, data}, () => show('已更新文件内容。'));
    } catch (error) {
      show(error.message);
    }
  };

  const isFileDrag = event => Array.from(event.dataTransfer.types).includes('Files');
  panel.addEventListener('dragover', event => {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    panel.classList.add('md-drop-active');
  });
  panel.addEventListener('dragleave', event => {
    if (!panel.contains(event.relatedTarget)) panel.classList.remove('md-drop-active');
  });
  let importing = false;
  panel.addEventListener('drop', async event => {
    panel.classList.remove('md-drop-active');
    if (!isFileDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (importing) return;
    importing = true;
    const [file,...others] = event.dataTransfer.files;
    try {
      if (!file || others.length || !/\.md$/i.test(file.name)) throw Error('请一次拖入一个 .md 文件。');

      const {files} = await request('read');
      const previous = files.find(row => row.name.toLowerCase() === file.name.toLowerCase());
      if (previous && !window.confirm('替换已有的「' + file.name + '」副本？')) return;
      const data = await markdownBytes(file);
      await save('mdSave',{id:previous?.id,name:file.name,data},reveal);
    } catch(error) {
      show(error.message);
    } finally {
      importing = false;
    }
  });

  return id => {
    updateId = id;
    picker.value = '';
    picker.click();
  };
}

async function insertMarkdown(site, request, id) {
  const {file} = await request('mdRead',{id});
  const bytes = Uint8Array.from(atob(file.data), char => char.charCodeAt(0));
  const attachment = new File([bytes],file.name,{type:'text/markdown'});
  return attachmentAdapter(site)(attachment);
}
