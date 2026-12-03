async function attachMarkdownToChatGPT(file) {
  const files = Array.isArray(file) ? file : [file];
  const route = location.href;
  const composer = [...document.querySelectorAll(
    '[data-composer-input] [contenteditable="true"], [data-composer-input][contenteditable="true"], #prompt-textarea'
  )].find(element => element.getClientRects().length);
  if (!composer) throw Error('找不到 ChatGPT 的聊天输入区，请打开新聊天或已有对话后重试。');

  const form = composer.closest('form');
  function findInput() {
    const candidates = [...document.querySelectorAll(
      'input[type="file"]:is(#upload-files, [data-testid="upload-files"], [data-testid="file-upload-input"]):not(:disabled)'
    )];
    if (form) {
      candidates.push(...[...form.querySelectorAll('input[type="file"]:not(:disabled)')].filter(input =>
        input.accept));
    }
    return attachmentInputPlan(candidates,files)?.input;
  }

  const plus = form?.querySelector('[data-testid="composer-plus-btn"]') ??
    [...document.querySelectorAll('[data-testid="composer-plus-btn"], button[aria-label="添加文件等"], button[aria-label="Add files and more"]')]
      .find(button => button.getClientRects().length && !button.disabled);
  const existing = findInput();
  let input = existing;
  let openedMenu = false;
  if (!input && plus && plus.getAttribute('aria-expanded') !== 'true') {
    /*
     * Some builds mount the file input with the menu. Radix uses pointerdown,
     * while other builds open the menu from click.
     */
    plus.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, composed:true, button:0, pointerType:'mouse'}));
    await new Promise(resolve => setTimeout(resolve, 50));
    if (plus.getAttribute('aria-expanded') !== 'true' && !findInput()) plus.click();
    openedMenu = true;
    for (let i = 0; i < 7 && !input; i++) {
      await new Promise(resolve => setTimeout(resolve, 65));
      input = findInput();
    }
  }
  if (location.href !== route || !composer.isConnected) throw Error('对话已切换，请重新点击文件卡片。');
  const compatible = await compatibleAttachmentFiles(files,input);
  if (location.href !== route || !composer.isConnected || input && !input.isConnected) {
    throw Error('ChatGPT 附件入口已变化，请重试。');
  }
  const transfer = new DataTransfer();
  for (const asset of compatible) transfer.items.add(asset);
  if (input) {
    if (input.files.length) throw Error('文件选择框还有待处理的附件，请稍后再试。');
    input.files = transfer.files;
    input.dispatchEvent(new Event('input', {bubbles:true, composed:true}));
    input.dispatchEvent(new Event('change', {bubbles:true, composed:true}));
    return '已交给 ChatGPT 处理，请在附件栏确认是否就绪。';
  }

  if (openedMenu && plus.getAttribute('aria-expanded') === 'true') plus.click();
  if (location.href !== route || !composer.isConnected) throw Error('对话已切换，请重新点击文件卡片。');
  const bounds = composer.getBoundingClientRect();
  const eventOptions = {bubbles:true, cancelable:true, composed:true, dataTransfer:transfer,
    clientX:bounds.left + bounds.width / 2, clientY:bounds.top + bounds.height / 2};
  composer.dispatchEvent(new DragEvent('dragenter', eventOptions));
  composer.dispatchEvent(new DragEvent('dragover', eventOptions));
  const handled = !composer.dispatchEvent(new DragEvent('drop', eventOptions));
  if (!handled) {
    const error = Error('无法确认 ChatGPT 是否接收拖放文件，请检查附件栏。');
    error.handoffUnknown = true;
    throw error;
  }
  return '已把文件交给 ChatGPT 的拖放入口，请在附件栏确认是否就绪。';
}
