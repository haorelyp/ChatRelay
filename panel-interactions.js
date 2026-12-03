function bindPanelResize(panel, layout, persist) {
  let active;
  for (const handle of panel.querySelectorAll('[data-resize]')) {
    const axes = handle.dataset.resize;
    handle.onpointerdown = event => {
      if (event.button !== 0 || active) return;
      event.preventDefault();
      const { width, height } = panel.getBoundingClientRect();
      active = { id: event.pointerId, x: event.clientX, y: event.clientY, width, height };
      handle.setPointerCapture(event.pointerId);
    };
    handle.onpointermove = event => {
      if (active?.id !== event.pointerId) return;
      const width = active.width + (axes.includes('x') ? active.x - event.clientX : 0);
      const height = active.height + (axes.includes('y') ? active.y - event.clientY : 0);
      active.size = layout({ width, height });
    };
    handle.onpointerup = event => {
      if (active?.id !== event.pointerId) return;
      const { size } = active;
      active = undefined;
      if (size) persist(size);
    };
    handle.onlostpointercapture = () => {
      if (!active) return;
      active = undefined;
      layout();
    };
  }
}

function bindCardReorder(list, persist) {
  let drag;
  let frame;

  function clearTarget() {
    drag.target?.removeAttribute('data-drop');
    drag.target = undefined;
  }

  function updateTarget() {
    clearTarget();
    const area = list.getBoundingClientRect();
    if (drag.x < area.left - 8 || drag.x > area.right + 8 ||
        drag.y < area.top - 36 || drag.y > area.bottom + 36) return;

    const peers = [...list.querySelectorAll('.phrase-card[data-id]')].filter(item => item !== drag.item);
    if (!peers.length) return;
    const target = peers.find(item => {
      const rect = item.getBoundingClientRect();
      return drag.y < rect.top + rect.height / 2;
    });
    drag.target = target ?? peers.at(-1);
    drag.after = !target;
    drag.target.dataset.drop = drag.after ? 'after' : 'before';
  }

  function scrollFrame() {
    if (!drag?.started) return;
    const { top, bottom, left, right } = list.getBoundingClientRect();
    if (drag.x >= left - 8 && drag.x <= right + 8 && drag.y >= top - 36 && drag.y <= bottom + 36) {
      const edge = 36;
      const velocity = drag.y < top + edge ? -Math.min(18, (top + edge - drag.y) / 2) :
        drag.y > bottom - edge ? Math.min(18, (drag.y - bottom + edge) / 2) : 0;
      if (velocity) {
        const previous = list.scrollTop;
        list.scrollTop += velocity;
        if (previous !== list.scrollTop) updateTarget();
      }
    }
    frame = requestAnimationFrame(scrollFrame);
  }

  function cancel() {
    if (!drag) return;
    clearTarget();
    drag.item.classList.remove('dragging');
    cancelAnimationFrame(frame);
    drag = undefined;
  }

  list.addEventListener('pointerdown', event => {
    const handle = event.target.closest('.drag-handle');
    if (!handle || event.button !== 0 || drag) return;
    event.preventDefault();
    drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, item: handle.closest('li') };
    handle.setPointerCapture(event.pointerId);
  });
  list.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!drag.started) {
      if (Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < 5) return;
      drag.started = true;
      drag.item.classList.add('dragging');
      frame = requestAnimationFrame(scrollFrame);
    }
    updateTarget();
  });
  list.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    if (drag.started) {
      drag.x = event.clientX;
      drag.y = event.clientY;
      updateTarget();
    }
    const { item, target, after } = drag;
    cancel();
    if (target) persist(item.dataset.id, target.dataset.id, after);
  });
  list.addEventListener('lostpointercapture', event => {
    if (drag?.id === event.pointerId) cancel();
  });
  return cancel;
}
