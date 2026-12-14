/* Standalone image viewer. Collections are identified by data-image-viewer. */
(() => {
  'use strict';
  const ready = () => {
    const icons = document.querySelector('.nav-tools use').getAttribute('href').split('#')[0];
    const svg = name => `<svg class="icon" aria-hidden="true"><use href="${icons}#${name}"></use></svg>`;
    const setControl = (button, label, icon) => {
      button.setAttribute('aria-label', label);
      button.setAttribute('title', label);
      button.dataset.tooltip = label;
      button.innerHTML = svg(icon);
    };
  // A shared, native dialog keeps both image collections keyboard accessible.
  const imageButtons = [...document.querySelectorAll('[data-image-viewer]')];
  if (imageButtons.length) {
    const viewer = document.createElement('dialog');
    viewer.className = 'image-viewer';
    viewer.setAttribute('aria-label', 'Image viewer');
    viewer.innerHTML = `
      <div class="viewer-toolbar">
        <button class="icon-control viewer-zoom" type="button" aria-label="Zoom in" aria-pressed="false" data-tooltip="Zoom in">${svg('zoom-in')}</button>
        <a class="icon-control viewer-original" target="_blank" rel="noopener" aria-label="Open original image" data-tooltip="Open original image">${svg('external-link')}</a>
        <button class="icon-control viewer-close" type="button" aria-label="Close image viewer" data-tooltip="Close">${svg('x')}</button>
      </div>
      <div class="viewer-stage"><img class="viewer-image" alt="" draggable="false"></div>
      <output class="viewer-counter" aria-live="polite"></output>
      <button class="icon-control viewer-prev" type="button" aria-label="Previous image" data-tooltip="Previous image">${svg('chevron-left')}</button>
      <button class="icon-control viewer-next" type="button" aria-label="Next image" data-tooltip="Next image">${svg('chevron-right')}</button>`;
    viewer.querySelectorAll('[data-tooltip]').forEach(button => { button.title = button.dataset.tooltip; });
    document.body.append(viewer);
    const image = viewer.querySelector('.viewer-image');
    const stage = viewer.querySelector('.viewer-stage');
    const zoomButton = viewer.querySelector('.viewer-zoom');
    const previous = viewer.querySelector('.viewer-prev');
    const next = viewer.querySelector('.viewer-next');
    let collection = [];
    let currentIndex = 0;
    let trigger = null;
    let previousOverflow = '';
    let drag = null;
    let suppressClick = false;
    let touchStart = null;

    function setZoom(zoomed) {
      viewer.classList.toggle('is-zoomed', zoomed);
      viewer.style.setProperty('--zoom-width', `${Math.max(image.naturalWidth, stage.clientWidth * 1.6)}px`);
      setControl(zoomButton, zoomed ? 'Fit image' : 'Zoom in', zoomed ? 'shrink' : 'zoom-in');
      zoomButton.setAttribute('aria-pressed', String(zoomed));
      stage.scrollTop = 0;
      stage.scrollLeft = 0;
    }

    function showImage(index) {
      currentIndex = (index + collection.length) % collection.length;
      const source = collection[currentIndex].querySelector('img');
      setZoom(false);
      image.src = source.dataset.large || source.currentSrc || source.src;
      image.alt = source.alt;
      viewer.querySelector('.viewer-original').href = source.dataset.original || source.src;
      viewer.querySelector('.viewer-counter').textContent = `${currentIndex + 1} / ${collection.length}`;
      previous.hidden = next.hidden = collection.length < 2;
    }

    function openViewer(button) {
      trigger = button;
      collection = imageButtons.filter(item => item.dataset.imageViewer === button.dataset.imageViewer);
      showImage(collection.indexOf(button));
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      viewer.showModal();
      viewer.querySelector('.viewer-close').focus({preventScroll: true});
    }

    imageButtons.forEach(button => button.addEventListener('click', () => openViewer(button)));
    previous.addEventListener('click', () => showImage(currentIndex - 1));
    next.addEventListener('click', () => showImage(currentIndex + 1));
    viewer.querySelector('.viewer-close').addEventListener('click', () => viewer.close());
    zoomButton.addEventListener('click', () => setZoom(!viewer.classList.contains('is-zoomed')));
    image.addEventListener('click', () => {
      if (!suppressClick) setZoom(!viewer.classList.contains('is-zoomed'));
      suppressClick = false;
    });
    viewer.addEventListener('close', () => {
      document.body.style.overflow = previousOverflow;
      setZoom(false);
      trigger?.focus({preventScroll: true});
    });
    viewer.addEventListener('keydown', event => {
      if (event.key === 'Tab') {
        const controls = [...viewer.querySelectorAll('button:not([hidden]),a[href]')]
          .filter(control => !control.disabled && control.getClientRects().length);
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
      if (event.key === 'ArrowLeft' && !viewer.classList.contains('is-zoomed')) {
        event.preventDefault();
        showImage(currentIndex - 1);
      }
      if (event.key === 'ArrowRight' && !viewer.classList.contains('is-zoomed')) {
        event.preventDefault();
        showImage(currentIndex + 1);
      }
    });
    stage.addEventListener('click', event => {
      if (event.target === stage && !viewer.classList.contains('is-zoomed')) viewer.close();
    });
    stage.addEventListener('pointerdown', event => {
      if (!viewer.classList.contains('is-zoomed') || event.pointerType === 'touch') return;
      drag = {x: event.clientX, y: event.clientY, left: stage.scrollLeft, top: stage.scrollTop};
      stage.setPointerCapture(event.pointerId);
      viewer.classList.add('is-dragging');
    });
    stage.addEventListener('pointermove', event => {
      if (!drag) return;
      const x = event.clientX - drag.x;
      const y = event.clientY - drag.y;
      if (Math.abs(x) + Math.abs(y) > 4) suppressClick = true;
      stage.scrollLeft = drag.left - x;
      stage.scrollTop = drag.top - y;
    });
    const finishDrag = () => {
      drag = null;
      viewer.classList.remove('is-dragging');
      setTimeout(() => { suppressClick = false; }, 0);
    };
    stage.addEventListener('pointerup', finishDrag);
    stage.addEventListener('pointercancel', finishDrag);
    stage.addEventListener('touchstart', event => {
      touchStart = event.touches.length === 1 ? {x: event.touches[0].clientX, y: event.touches[0].clientY} : null;
    }, {passive: true});
    stage.addEventListener('touchend', event => {
      if (!touchStart || viewer.classList.contains('is-zoomed')) return;
      const dx = event.changedTouches[0].clientX - touchStart.x;
      const dy = event.changedTouches[0].clientY - touchStart.y;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        suppressClick = true;
        showImage(currentIndex + (dx < 0 ? 1 : -1));
        setTimeout(() => { suppressClick = false; }, 400);
      }
      touchStart = null;
    }, {passive: true});
  }

  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true });
  else ready();
})();
