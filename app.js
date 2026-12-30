(() => {
  'use strict';

  let catalog = window.BETEL_CATALOG || { config: {}, banners: [], marcas: [] };
  let marcas = Array.isArray(catalog.marcas) ? catalog.marcas : [];

  const splashEl = document.getElementById('splash');
  const viewHome = document.getElementById('view-home');
  const viewMarca = document.getElementById('view-marca');
  const brandsGrid = document.getElementById('brands-grid');
  const contadorEl = document.getElementById('contador');
  const searchInput = document.getElementById('brand-search');
  const homeBrandLink = document.getElementById('home-brand-link');
  const btnVolver = document.getElementById('btn-volver');
  const bannersHome = document.getElementById('banners-home');

  const marcaTopbarName = document.getElementById('marca-topbar-name');
  const marcaTopbarCount = document.getElementById('marca-topbar-count');
  const marcaHeroLogo = document.getElementById('marca-hero-logo');
  const marcaHeroTitle = document.getElementById('marca-hero-title');
  const marcaHeroDesc = document.getElementById('marca-hero-desc');
  const marcaHeroAccent = document.getElementById('marca-hero-accent');
  const mediaGrid = document.getElementById('media-grid');

  const lightbox = document.getElementById('lightbox');
  const lbImg = document.getElementById('lb-img');
  const lbCounter = document.getElementById('lb-counter');
  const lbDownload = document.getElementById('lb-download');
  const lbClose = document.getElementById('lb-close');
  const lbPrev = document.getElementById('lb-prev');
  const lbNext = document.getElementById('lb-next');
  const lbStage = document.getElementById('lb-stage');
  const lbZoomIn = document.getElementById('lb-zoom-in');
  const lbZoomOut = document.getElementById('lb-zoom-out');
  const lbZoomReset = document.getElementById('lb-zoom-reset');

  let lbItems = [];
  let lbIdx = 0;
  let lbBrandSlug = '';

  // Estado del visor de zoom y arrastre
  const MIN_ZOOM = 1;
  const MAX_ZOOM = 4;
  const ZOOM_STEP = 0.5;
  let zoomScale = 1;
  let panX = 0;
  let panY = 0;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragOriginX = 0;
  let dragOriginY = 0;
  let touchStartX = null;
  let touchStartY = null;
  let touchMoved = false;
  let lastTapTime = 0;
  let pinchStartDist = null;
  let pinchStartScale = 1;

  function normalizeText(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  function formatCount(count, singular, plural) {
    return `${count} ${count === 1 ? singular : plural}`;
  }

  function showView(activeEl) {
    viewHome.classList.toggle('active', activeEl === viewHome);
    viewMarca.classList.toggle('active', activeEl === viewMarca);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function renderBanners() {
    if (!bannersHome || !Array.isArray(catalog.banners)) return;
    const companyName = catalog.config?.nombre || 'GRUPO EMPRESARIAL BETEL';
    const slots = bannersHome.querySelectorAll('.banner-slot');
    [0, 1].forEach((i) => {
      const slot = slots[i];
      if (!slot) return;
      const src = catalog.banners[i];
      if (!src) return;
      const img = slot.querySelector('img');
      if (img && img.getAttribute('src') !== src) {
        img.src = src;
      }
      const label = slot.querySelector('.banner-label');
      if (label) label.textContent = companyName;
    });
  }

  function renderConfig() {
    if (catalog.config?.nombre) {
      const titleEl = document.getElementById('cfg-title');
      if (titleEl) titleEl.textContent = catalog.config.nombre;
    }
    if (catalog.config?.slogan) {
      const subEl = document.getElementById('cfg-subtitle');
      if (subEl) subEl.textContent = catalog.config.slogan;
    }
    renderBanners();
  }

  function renderBrands(filterText = '') {
    const query = normalizeText(filterText);
    const filtered = query
      ? marcas.filter((m) => normalizeText(m.nombre).includes(query) || normalizeText(m.desc).includes(query))
      : marcas;

    brandsGrid.replaceChildren();
    contadorEl.textContent = formatCount(filtered.length, 'marca', 'marcas');

    if (!filtered.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const title = document.createElement('p');
      title.textContent = filterText.trim() ? 'No se encontraron marcas' : 'Sin marcas registradas';
      const hint = document.createElement('small');
      hint.textContent = filterText.trim() ? `Sin resultados para "${filterText.trim()}".` : 'Pronto agregaremos nuevas marcas.';
      empty.append(title, hint);
      brandsGrid.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    filtered.forEach((m, index) => {
      const mediaCount = Array.isArray(m.media) ? m.media.length : 0;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'brand-card';
      card.style.animationDelay = `${Math.min(index * 0.04, 0.5)}s`;
      card.setAttribute('aria-label', `Ver catálogo de ${m.nombre} (${formatCount(mediaCount, 'archivo', 'archivos')})`);
      card.addEventListener('click', () => {
        window.location.hash = `#marca/${encodeURIComponent(m.slug)}`;
      });

      const logoWrap = document.createElement('div');
      logoWrap.className = 'brand-logo-wrap';

      if (m.logo) {
        const img = document.createElement('img');
        img.src = m.logo;
        img.alt = m.nombre;
        img.loading = 'lazy';
        img.decoding = 'async';
        logoWrap.appendChild(img);
      }

      const topBar = document.createElement('div');
      topBar.className = 'brand-top-bar';
      topBar.style.background = m.color || '#0b3178';
      logoWrap.appendChild(topBar);

      const info = document.createElement('div');
      info.className = 'brand-info';

      const nameRow = document.createElement('div');
      nameRow.className = 'brand-name';

      const dot = document.createElement('span');
      dot.className = 'color-dot';
      dot.style.background = m.color || '#0b3178';

      const nameText = document.createElement('span');
      nameText.className = 'brand-name-text';
      nameText.textContent = m.nombre;

      nameRow.append(dot, nameText);

      const count = document.createElement('div');
      count.className = 'brand-count';
      count.textContent = formatCount(mediaCount, 'archivo', 'archivos');

      info.append(nameRow, count);
      card.append(logoWrap, info);
      fragment.appendChild(card);
    });

    brandsGrid.appendChild(fragment);
  }

  function applyAspectClass(el, img) {
    if (!img.naturalWidth || !img.naturalHeight) return;
    const ratio = img.naturalWidth / img.naturalHeight;
    el.classList.remove('landscape', 'portrait', 'square');
    if (ratio > 1.12) el.classList.add('landscape');
    else if (ratio < 0.89) el.classList.add('portrait');
    else el.classList.add('square');
  }

  function openMarca(slug) {
    const m = marcas.find((item) => item.slug === slug);
    if (!m) {
      window.location.hash = '';
      return;
    }

    lbItems = Array.isArray(m.media) ? m.media : [];
    lbBrandSlug = m.slug;

    document.title = `${m.nombre} — Catálogo Grupo Empresarial Betel`;
    marcaTopbarName.textContent = m.nombre;
    marcaTopbarCount.textContent = formatCount(lbItems.length, 'archivo', 'archivos');

    marcaHeroLogo.replaceChildren();
    if (m.logo) {
      const heroImg = document.createElement('img');
      heroImg.src = m.logo;
      heroImg.alt = `Logo de ${m.nombre}`;
      marcaHeroLogo.appendChild(heroImg);
    }

    marcaHeroTitle.textContent = m.nombre;
    marcaHeroDesc.textContent = m.desc || `Catálogo comercial de ${m.nombre}`;
    marcaHeroAccent.style.background = m.color || '#ea231c';

    mediaGrid.replaceChildren();

    if (!lbItems.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const p = document.createElement('p');
      p.textContent = 'Sin archivos disponibles';
      empty.appendChild(p);
      mediaGrid.appendChild(empty);
    } else {
      const fragment = document.createDocumentFragment();
      lbItems.forEach((item, index) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'media-item';
        card.setAttribute('aria-label', `Ampliar hoja ${index + 1} de ${lbItems.length} — ${m.nombre}`);
        card.addEventListener('click', () => openLightbox(index));

        const img = document.createElement('img');
        img.src = item.src;
        img.alt = item.nombre ? `${m.nombre} — ${item.nombre}` : `${m.nombre} — Hoja ${index + 1}`;
        img.loading = index < 4 ? 'eager' : 'lazy';
        img.decoding = 'async';

        if (img.complete && img.naturalWidth > 0) {
          applyAspectClass(card, img);
        } else {
          img.addEventListener('load', () => applyAspectClass(card, img), { once: true });
        }

        const badge = document.createElement('span');
        badge.className = 'media-badge';
        badge.textContent = String(index + 1);
        badge.setAttribute('aria-hidden', 'true');

        card.append(img, badge);
        fragment.appendChild(card);
      });
      mediaGrid.appendChild(fragment);
    }

    showView(viewMarca);
  }

  function openHome() {
    if (lightbox.open) lightbox.close();
    document.title = `Catálogo — ${catalog.config?.nombre || 'Grupo Empresarial Betel'}`;
    showView(viewHome);
  }

  function handleRoute() {
    const hash = window.location.hash || '';
    if (hash.startsWith('#marca/')) {
      const slug = decodeURIComponent(hash.slice('#marca/'.length));
      openMarca(slug);
    } else {
      openHome();
    }
  }

  // ── Zoom & Pan en Lightbox ──
  function clampPan(nextX, nextY, scale) {
    if (scale <= 1.01) return { x: 0, y: 0 };
    const stageRect = lbStage.getBoundingClientRect();
    const imgW = lbImg.offsetWidth || stageRect.width;
    const imgH = lbImg.offsetHeight || stageRect.height;
    const maxX = Math.max(0, (imgW * scale - stageRect.width) / 2 + 40);
    const maxY = Math.max(0, (imgH * scale - stageRect.height) / 2 + 40);
    return {
      x: Math.max(-maxX, Math.min(maxX, nextX)),
      y: Math.max(-maxY, Math.min(maxY, nextY)),
    };
  }

  function applyTransform() {
    lbImg.style.transform = `translate3d(${panX}px, ${panY}px, 0) scale(${zoomScale})`;
    lbImg.classList.toggle('is-zoomed', zoomScale > 1.01);
    if (lbZoomReset) {
      lbZoomReset.textContent = `${Math.round(zoomScale * 100)}%`;
    }
    if (lbZoomOut) lbZoomOut.disabled = zoomScale <= MIN_ZOOM + 0.01;
    if (lbZoomIn) lbZoomIn.disabled = zoomScale >= MAX_ZOOM - 0.01;
  }

  function resetZoom() {
    zoomScale = 1;
    panX = 0;
    panY = 0;
    isDragging = false;
    lbImg.classList.remove('is-dragging');
    applyTransform();
  }

  function setZoom(targetScale, originClientX, originClientY) {
    const clampedScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(targetScale * 100) / 100));
    if (clampedScale === zoomScale) return;

    if (clampedScale <= 1.01) {
      zoomScale = 1;
      panX = 0;
      panY = 0;
      applyTransform();
      return;
    }

    if (typeof originClientX === 'number' && typeof originClientY === 'number') {
      const rect = lbStage.getBoundingClientRect();
      const cx = originClientX - (rect.left + rect.width / 2);
      const cy = originClientY - (rect.top + rect.height / 2);
      const ratio = clampedScale / zoomScale;
      const nextX = cx - (cx - panX) * ratio;
      const nextY = cy - (cy - panY) * ratio;
      const clamped = clampPan(nextX, nextY, clampedScale);
      panX = clamped.x;
      panY = clamped.y;
    } else {
      const clamped = clampPan(panX, panY, clampedScale);
      panX = clamped.x;
      panY = clamped.y;
    }

    zoomScale = clampedScale;
    applyTransform();
  }

  function toggleZoomAt(clientX, clientY) {
    if (zoomScale > 1.05) {
      resetZoom();
    } else {
      setZoom(2.5, clientX, clientY);
    }
  }

  function preloadSlide(index) {
    if (!lbItems.length) return;
    const item = lbItems[(index + lbItems.length) % lbItems.length];
    if (!item) return;
    const preload = new Image();
    preload.src = item.src;
  }

  function renderLightbox() {
    if (!lbItems.length) return;
    resetZoom();
    const item = lbItems[lbIdx];
    const hasMultiple = lbItems.length > 1;
    lbPrev.hidden = !hasMultiple;
    lbNext.hidden = !hasMultiple;
    lbImg.src = item.src;
    lbImg.alt = item.nombre || `Hoja ${lbIdx + 1}`;
    lbCounter.textContent = `${lbIdx + 1} / ${lbItems.length}`;
    lbDownload.href = item.src;
    const pad = String(lbIdx + 1).padStart(2, '0');
    lbDownload.download = `${lbBrandSlug || 'betel'}-${pad}.webp`;

    if (hasMultiple) {
      preloadSlide(lbIdx + 1);
      preloadSlide(lbIdx - 1);
    }
  }

  function openLightbox(index) {
    if (!lbItems.length) return;
    lbIdx = index;
    renderLightbox();
    if (typeof lightbox.showModal === 'function') {
      lightbox.showModal();
    } else {
      lightbox.setAttribute('open', '');
    }
    lbClose.focus();
  }

  function closeLightbox() {
    resetZoom();
    if (typeof lightbox.close === 'function') {
      lightbox.close();
    } else {
      lightbox.removeAttribute('open');
    }
  }

  function navLightbox(delta) {
    if (lbItems.length < 2) return;
    lbIdx = (lbIdx + delta + lbItems.length) % lbItems.length;
    renderLightbox();
  }

  // Event bindings
  searchInput.addEventListener('input', () => renderBrands(searchInput.value));

  homeBrandLink.addEventListener('click', (e) => {
    e.preventDefault();
    searchInput.value = '';
    renderBrands('');
    if (window.location.hash) window.location.hash = '';
    else openHome();
  });

  btnVolver.addEventListener('click', () => {
    window.location.hash = '';
  });

  lbClose.addEventListener('click', closeLightbox);
  lbPrev.addEventListener('click', () => navLightbox(-1));
  lbNext.addEventListener('click', () => navLightbox(1));

  lbZoomIn.addEventListener('click', () => setZoom(zoomScale + ZOOM_STEP));
  lbZoomOut.addEventListener('click', () => setZoom(zoomScale - ZOOM_STEP));
  lbZoomReset.addEventListener('click', resetZoom);

  // Cerrar lightbox haciendo clic fuera de la imagen (solo cuando no se está haciendo zoom/arrastre)
  lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox || (e.target === lbStage && zoomScale <= 1.01)) {
      closeLightbox();
    }
  });

  lightbox.addEventListener('close', resetZoom);

  // Zoom con rueda del mouse
  lbStage.addEventListener('wheel', (e) => {
    if (!lightbox.open) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.35 : -0.35;
    setZoom(zoomScale + delta, e.clientX, e.clientY);
  }, { passive: false });

  // Doble clic en desktop para zoom
  lbImg.addEventListener('dblclick', (e) => {
    e.preventDefault();
    toggleZoomAt(e.clientX, e.clientY);
  });

  // Arrastrar con mouse cuando está con zoom
  lbImg.addEventListener('mousedown', (e) => {
    if (zoomScale <= 1.01 || e.button !== 0) return;
    e.preventDefault();
    isDragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragOriginX = panX;
    dragOriginY = panY;
    lbImg.classList.add('is-dragging');
  });

  window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const clamped = clampPan(dragOriginX + (e.clientX - dragStartX), dragOriginY + (e.clientY - dragStartY), zoomScale);
    panX = clamped.x;
    panY = clamped.y;
    applyTransform();
  });

  window.addEventListener('mouseup', () => {
    if (!isDragging) return;
    isDragging = false;
    lbImg.classList.remove('is-dragging');
  });

  // Gestos táctiles en móvil: pellizco para zoom, arrastrar cuando hay zoom, doble toque, swipe si zoom=1
  function getTouchDistance(t1, t2) {
    return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
  }

  lbStage.addEventListener('touchstart', (e) => {
    if (e.target.closest('.lb-nav')) return;
    if (e.touches.length === 2) {
      pinchStartDist = getTouchDistance(e.touches[0], e.touches[1]);
      pinchStartScale = zoomScale;
      isDragging = false;
      lbImg.classList.add('is-dragging');
      return;
    }
    if (e.touches.length === 1) {
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      touchMoved = false;
      if (zoomScale > 1.01) {
        isDragging = true;
        dragStartX = e.touches[0].clientX;
        dragStartY = e.touches[0].clientY;
        dragOriginX = panX;
        dragOriginY = panY;
        lbImg.classList.add('is-dragging');
      }
    }
  }, { passive: true });

  lbStage.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2 && pinchStartDist) {
      e.preventDefault();
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      setZoom(pinchStartScale * (dist / pinchStartDist), midX, midY);
      return;
    }
    if (e.touches.length === 1 && isDragging && zoomScale > 1.01) {
      e.preventDefault();
      touchMoved = true;
      const clamped = clampPan(
        dragOriginX + (e.touches[0].clientX - dragStartX),
        dragOriginY + (e.touches[0].clientY - dragStartY),
        zoomScale
      );
      panX = clamped.x;
      panY = clamped.y;
      applyTransform();
      return;
    }
    if (e.touches.length === 1 && touchStartX !== null) {
      const dx = Math.abs(e.touches[0].clientX - touchStartX);
      const dy = Math.abs(e.touches[0].clientY - touchStartY);
      if (dx > 10 || dy > 10) touchMoved = true;
    }
  }, { passive: false });

  lbStage.addEventListener('touchend', (e) => {
    if (e.target.closest('.lb-nav')) return;
    if (e.touches.length < 2) {
      pinchStartDist = null;
    }
    if (e.touches.length === 0) {
      const wasDragging = isDragging;
      isDragging = false;
      lbImg.classList.remove('is-dragging');

      const changed = e.changedTouches[0];
      if (!changed) return;

      // Doble toque para alternar zoom
      if (!touchMoved) {
        const now = Date.now();
        if (now - lastTapTime < 280) {
          toggleZoomAt(changed.clientX, changed.clientY);
          lastTapTime = 0;
          touchStartX = null;
          return;
        }
        lastTapTime = now;
      }

      // Swipe horizontal para cambiar de hoja solo sin zoom
      if (!wasDragging && zoomScale <= 1.01 && touchStartX !== null) {
        const dx = changed.clientX - touchStartX;
        const dy = changed.clientY - (touchStartY ?? changed.clientY);
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
          navLightbox(dx < 0 ? 1 : -1);
        }
      }
      touchStartX = null;
      touchStartY = null;
    }
  }, { passive: true });

  // Atajos de teclado dentro del lightbox
  document.addEventListener('keydown', (e) => {
    if (!lightbox.open) return;
    if (e.key === 'ArrowLeft') navLightbox(-1);
    else if (e.key === 'ArrowRight') navLightbox(1);
    else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      setZoom(zoomScale + ZOOM_STEP);
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      setZoom(zoomScale - ZOOM_STEP);
    } else if (e.key === '0') {
      e.preventDefault();
      resetZoom();
    }
  });

  window.addEventListener('hashchange', handleRoute);

  async function loadLiveCatalog() {
    if (!/^https?:$/i.test(window.location.protocol)) {
      return catalog;
    }
    const sources = [
      'api.php?action=catalog',
      `data/catalog.json?v=${Date.now()}`,
    ];
    for (const url of sources) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) continue;
        const data = await res.json();
        if (data && Array.isArray(data.marcas)) {
          return data;
        }
      } catch (_) {
        // Fallback al siguiente origen
      }
    }
    return catalog;
  }

  // Inicialización
  async function init() {
    renderConfig();
    renderBrands();
    handleRoute();

    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hideSplash = () => {
      if (!splashEl || !splashEl.parentNode) return;
      splashEl.classList.add('hidden');
      window.setTimeout(() => splashEl.remove(), prefersReduced ? 0 : 480);
    };

    const splashTimer = window.setTimeout(hideSplash, prefersReduced ? 0 : 650);

    try {
      const live = await loadLiveCatalog();
      if (live && live !== catalog) {
        catalog = live;
        marcas = Array.isArray(catalog.marcas) ? catalog.marcas : [];
        renderConfig();
        renderBrands(searchInput.value);
        handleRoute();
      }
    } finally {
      if (prefersReduced) {
        window.clearTimeout(splashTimer);
        hideSplash();
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
