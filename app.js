(() => {
  'use strict';

  const catalog = window.BETEL_CATALOG || { config: {}, banners: [], marcas: [] };
  const marcas = Array.isArray(catalog.marcas) ? catalog.marcas : [];

  const splashEl = document.getElementById('splash');
  const viewHome = document.getElementById('view-home');
  const viewMarca = document.getElementById('view-marca');
  const brandsGrid = document.getElementById('brands-grid');
  const contadorEl = document.getElementById('contador');
  const searchInput = document.getElementById('brand-search');
  const homeBrandLink = document.getElementById('home-brand-link');
  const btnVolver = document.getElementById('btn-volver');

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

  let lbItems = [];
  let lbIdx = 0;
  let lbBrandSlug = '';
  let touchStartX = null;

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
      title.textContent = 'No se encontraron marcas';
      const hint = document.createElement('small');
      hint.textContent = `Sin resultados para "${filterText.trim()}".`;
      empty.append(title, hint);
      brandsGrid.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    filtered.forEach((m, index) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'brand-card';
      card.style.animationDelay = `${Math.min(index * 0.04, 0.5)}s`;
      card.setAttribute('aria-label', `Ver catálogo de ${m.nombre} (${formatCount(m.media.length, 'archivo', 'archivos')})`);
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
      count.textContent = formatCount(m.media.length, 'archivo', 'archivos');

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

    document.title = `${m.nombre} — Catálogo Grupo Empresarial Betel`;
    marcaTopbarName.textContent = m.nombre;
    const countLabel = formatCount(m.media.length, 'archivo', 'archivos');
    marcaTopbarCount.textContent = countLabel;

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

    lbItems = Array.isArray(m.media) ? m.media : [];
    lbBrandSlug = m.slug;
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

  function preloadSlide(index) {
    if (!lbItems.length) return;
    const item = lbItems[(index + lbItems.length) % lbItems.length];
    if (!item) return;
    const preload = new Image();
    preload.src = item.src;
  }

  function renderLightbox() {
    if (!lbItems.length) return;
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

  // Cerrar lightbox haciendo clic fuera de la imagen
  lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox || e.target === lbStage) {
      closeLightbox();
    }
  });

  // Navegación por teclado dentro del lightbox
  document.addEventListener('keydown', (e) => {
    if (!lightbox.open) return;
    if (e.key === 'ArrowLeft') navLightbox(-1);
    else if (e.key === 'ArrowRight') navLightbox(1);
  });

  // Swipe en móvil dentro del lightbox
  lbStage.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) touchStartX = e.touches[0].clientX;
  }, { passive: true });

  lbStage.addEventListener('touchend', (e) => {
    if (touchStartX === null || !e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    touchStartX = null;
    if (Math.abs(dx) > 48) {
      navLightbox(dx < 0 ? 1 : -1);
    }
  }, { passive: true });

  window.addEventListener('hashchange', handleRoute);

  // Inicialización
  function init() {
    if (catalog.config?.nombre) {
      const titleEl = document.getElementById('cfg-title');
      if (titleEl) titleEl.textContent = catalog.config.nombre;
    }
    if (catalog.config?.slogan) {
      const subEl = document.getElementById('cfg-subtitle');
      if (subEl) subEl.textContent = catalog.config.slogan;
    }

    renderBrands();
    handleRoute();

    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => {
      splashEl.classList.add('hidden');
      window.setTimeout(() => splashEl.remove(), prefersReduced ? 0 : 480);
    }, prefersReduced ? 0 : 650);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
