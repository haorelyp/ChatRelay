async function attachMarkdownToGemini(file) {
  const requested = Array.isArray(file) ? file : [file];
  const url = location.href;
  if (document.querySelector('user-query-content .edit-form')?.getClientRects().length) {
    throw Error('请先退出已发送提示词的编辑，再向底部输入区添加附件。');
  }
  // Gemini can silently discard WebP even when the chooser advertises image/*.
  const files = await Promise.all(requested.map(asset =>
    asset.type === 'image/webp' ? attachmentPng(asset) : asset));
  if (location.href !== url || document.querySelector('user-query-content .edit-form')?.getClientRects().length) {
    throw Error('Gemini 输入区已切换，请重试。');
  }
  const plainMarkdown = files.map(asset => asset.type === 'text/markdown'
    ? new File([asset],asset.name,{type:'text/plain'}) : asset);
  const findInput = () => {
    const inputs = [...document.querySelectorAll('input[type="file"]:not(:disabled)')].filter(input =>
      input.matches('.hidden-file-input') || !!input.closest('input-area, input-area-v2, .input-area-container'));
    return attachmentInputPlan(inputs,files) ?? attachmentInputPlan(inputs,plainMarkdown);
  };
  const loginRequired = () => [...document.querySelectorAll('[data-test-id="sign-out-banner"]')]
    .some(banner => banner.getClientRects().length);
  let plan = findInput();
  let openedByExtension;
  function menuOpen(button) {
    const expanded = button.getAttribute('aria-expanded');
    if (expanded !== null) return expanded === 'true';
    const panel = document.getElementById(button.getAttribute('aria-controls') || button.getAttribute('aria-owns'));
    return !!panel?.getClientRects().length;
  }
  try {
    if (!plan) {
      const tools = [...document.querySelectorAll('button[aria-label]')].find(button =>
        button.getClientRects().length && /^(上传和工具|Upload and tools)$/i.test(button.getAttribute('aria-label')));
      if (tools && !menuOpen(tools)) {
        openedByExtension = tools;
        tools.click();
      }
      for (let i = 0; tools && i < 12 && !plan; i++) {
        await new Promise(resolve => setTimeout(resolve, 70));
        if (location.href !== url) throw Error('对话已切换，请重新点击文件卡片。');
        if (loginRequired()) throw Error('Gemini 需要登录后才能添加附件。');
        plan = findInput();
      }
    }
    if (loginRequired()) throw Error('Gemini 需要登录后才能添加附件。');
    const input = plan?.input;
    if (!input || !input.isConnected) {
      const error = Error('没有找到支持这些文件的原生附件入口。');
      error.geminiSplitAttachments = files.length > 1;
      throw error;
    }
    if (input.files.length) throw Error('当前文件选择框已有待处理文件，完成后再试。');
    const compatible = await compatibleAttachmentFiles(plan.files,input);
    if (location.href !== url || !input.isConnected || input.files.length) throw Error('Gemini 附件入口已变化，请重试。');
    const composer = [...document.querySelectorAll('rich-textarea .ql-editor[contenteditable="true"]')]
      .find(editor => editor.getClientRects().length && !editor.closest('user-query-content'));
    const scope = composer?.closest('.input-area-container, input-area-v2, input-area') ??
      composer?.closest('.text-input-field, form');
    const previews = () => [...(scope?.querySelectorAll('uploader-file-preview, file-preview, [data-test-id*="file-preview"]') ?? [])]
      .filter(tile => tile.getClientRects().length && !tile.parentElement.closest('uploader-file-preview, file-preview, [data-test-id*="file-preview"]'));
    const before = previews().length;
    const transfer = new DataTransfer();
    for (const asset of compatible) transfer.items.add(asset);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', {bubbles:true}));
    if (!scope) return '已交给 Gemini 处理。请查看附件栏，确认文件上传完成后再发送。';
    for (let i = 0; i < 45; i++) {
      if (location.href !== url || !scope.isConnected) throw Error('Gemini 对话或输入区已切换，请检查草稿。');
      if (previews().length >= before + compatible.length) return 'Gemini 草稿已显示附件，请确认上传状态。';
      await new Promise(resolve => setTimeout(resolve,100));
    }
    const count = Math.max(0,previews().length - before);
    throw Error('Gemini 附件栏只确认了 ' + count + '/' + compatible.length + ' 项，请检查草稿。');
  } finally {
    if (openedByExtension?.isConnected && location.href === url && menuOpen(openedByExtension)) {
      openedByExtension.click();
    }
  }
}
