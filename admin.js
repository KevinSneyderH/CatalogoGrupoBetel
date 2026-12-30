(() => {
  'use strict';

  const API_URL = 'api.php';
  let csrfToken = null;
  let catalog = { config: { nombre: '', slogan: '' }, banners: ['', ''], marcas: [] };
  let editingMarcaId = null;
  let pendingLogoFile = null;
  let pendingRemoveLogo = false;
  let pendingNewMediaFiles = [];
  let replaceMediaIdx = -1;
  let activeBannerIdx = 0;
  let toastTimer = null;

  // Panels
  const panelLoading = document.getElementById('panel-loading');
  const panelSetup = document.getElementById('panel-setup');
  const panelLogin = document.getElementById('panel-login');
  const panelDashboard = document.getElementById('panel-dashboard');

  // Auth forms
  const formSetup = document.getElementById('form-setup');
  const setupError = document.getElementById('setup-error');
  const formLogin = document.getElementById('form-login');
  const loginError = document.getElementById('login-error');

  // Dashboard elements
  const formConfig = document.getElementById('form-config');
  const cfgNombre = document.getElementById('cfg-nombre');
  const cfgSlogan = document.getElementById('cfg-slogan');
  const bannerFileInput = document.getElementById('banner-file-input');
  const adminMarcasCount = document.getElementById('admin-marcas-count');
  const adminMarcasList = document.getElementById('admin-marcas-list');
  const btnNewMarca = document.getElementById('btn-new-marca');
  const btnBackup = document.getElementById('btn-backup');
  const btnLogout = document.getElementById('btn-logout');
  const btnOpenPass = document.getElementById('btn-open-pass');

  // Brand modal elements
  const marcaModal = document.getElementById('marca-modal');
  const marcaModalTitle = document.getElementById('marca-modal-title');
  const btnCloseMarca = document.getElementById('btn-close-marca');
  const btnDoneMarca = document.getElementById('btn-done-marca');
  const formMarca = document.getElementById('form-marca');
  const mNombre = document.getElementById('m-nombre');
  const mColor = document.getElementById('m-color');
  const mDesc = document.getElementById('m-desc');
  const mLogoPreview = document.getElementById('m-logo-preview');
  const btnPickLogo = document.getElementById('btn-pick-logo');
  const btnRemoveLogo = document.getElementById('btn-remove-logo');
  const mLogoInput = document.getElementById('m-logo-input');
  const btnSaveMarca = document.getElementById('btn-save-marca');

  // Media editor elements
  const mMediaCount = document.getElementById('m-media-count');
  const mMediaNote = document.getElementById('m-media-note');
  const mUploadStatus = document.getElementById('m-upload-status');
  const mMediaGrid = document.getElementById('m-media-grid');
  const btnAddMedia = document.getElementById('btn-add-media');
  const mMediaInput = document.getElementById('m-media-input');
  const mReplaceInput = document.getElementById('m-replace-input');

  // Password modal elements
  const passwordModal = document.getElementById('password-modal');
  const btnClosePass = document.getElementById('btn-close-pass');
  const btnCancelPass = document.getElementById('btn-cancel-pass');
  const formPassword = document.getElementById('form-password');
  const cpError = document.getElementById('cp-error');

  const toastEl = document.getElementById('toast');

  function showToast(msg, type = 'ok') {
    toastEl.textContent = msg;
    toastEl.className = type;
    toastEl.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 3000);
  }

  function showPanel(panel) {
    panelLoading.hidden = panel !== panelLoading;
    panelSetup.hidden = panel !== panelSetup;
    panelLogin.hidden = panel !== panelLogin;
    panelDashboard.hidden = panel !== panelDashboard;
  }

  async function apiRequest(action, options = {}) {
    const method = options.method || 'GET';
    const headers = {};
    let body = undefined;

    if (csrfToken && method !== 'GET') {
      headers['X-CSRF-Token'] = csrfToken;
    }

    if (options.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.json);
    } else if (options.formData instanceof FormData) {
      body = options.formData;
    }

    const res = await fetch(`${API_URL}?action=${encodeURIComponent(action)}`, {
      method,
      headers,
      body,
      credentials: 'same-origin',
      cache: 'no-store',
    });

    let data = null;
    try {
      data = await res.json();
    } catch (_) {
      throw new Error(`Error del servidor (HTTP ${res.status}).`);
    }

    if (res.status === 401 && action !== 'login' && action !== 'auth_status') {
      csrfToken = null;
      if (marcaModal.open) marcaModal.close();
      if (passwordModal.open) passwordModal.close();
      showPanel(panelLogin);
      throw new Error(data?.error || 'Sesión expirada.');
    }

    if (!res.ok || data?.ok === false) {
      throw new Error(data?.error || `Error en la solicitud (HTTP ${res.status}).`);
    }
    return data;
  }

  // Optimización automática a WebP en el navegador antes de subir
  function compressImageToWebP(file, maxDim = 1800, quality = 0.86) {
    return new Promise((resolve) => {
      if (!file || !/^image\/(jpeg|png|webp)$/i.test(file.type)) {
        resolve(file);
        return;
      }
      // Si ya es WebP pequeño, conservarlo tal cual
      if (file.type === 'image/webp' && file.size < 320 * 1024) {
        resolve(file);
        return;
      }
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          let w = img.naturalWidth;
          let h = img.naturalHeight;
          if (w > maxDim || h > maxDim) {
            if (w >= h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob(
            (blob) => {
              if (!blob || (blob.size >= file.size && file.type === 'image/webp')) {
                resolve(file);
                return;
              }
              const baseName = file.name.replace(/\.[^.]+$/, '') || 'imagen';
              resolve(new File([blob], `${baseName}.webp`, { type: 'image/webp' }));
            },
            'image/webp',
            quality
          );
        };
        img.onerror = () => resolve(file);
        img.src = ev.target.result;
      };
      reader.onerror = () => resolve(file);
      reader.readAsDataURL(file);
    });
  }

  function renderDashboard() {
    cfgNombre.value = catalog.config?.nombre || '';
    cfgSlogan.value = catalog.config?.slogan || '';

    [0, 1].forEach((i) => {
      const img = document.getElementById(`banner-prev-${i}`);
      const src = catalog.banners?.[i];
      if (src) {
        img.src = src;
        img.hidden = false;
      } else {
        img.hidden = true;
      }
    });

    const marcas = Array.isArray(catalog.marcas) ? catalog.marcas : [];
    adminMarcasCount.textContent = String(marcas.length);
    adminMarcasList.replaceChildren();

    if (!marcas.length) {
      const p = document.createElement('p');
      p.className = 'field-hint';
      p.textContent = 'Aún no hay marcas. Haz clic en "＋ Nueva marca" para empezar.';
      adminMarcasList.appendChild(p);
      return;
    }

    const frag = document.createDocumentFragment();
    marcas.forEach((m, idx) => {
      const row = document.createElement('div');
      row.className = 'marca-row';

      const logoBox = document.createElement('div');
      logoBox.className = 'marca-row-logo';
      if (m.logo) {
        const img = document.createElement('img');
        img.src = m.logo;
        img.alt = m.nombre;
        logoBox.appendChild(img);
      } else {
        logoBox.textContent = '🏷';
      }

      const info = document.createElement('div');
      info.className = 'marca-row-info';

      const nameRow = document.createElement('div');
      nameRow.className = 'marca-row-name';
      const dot = document.createElement('span');
      dot.className = 'color-dot';
      dot.style.background = m.color || '#0b3178';
      const nameText = document.createElement('span');
      nameText.textContent = m.nombre;
      nameRow.append(dot, nameText);

      const n = Array.isArray(m.media) ? m.media.length : 0;
      const meta = document.createElement('div');
      meta.className = 'marca-row-meta';
      meta.textContent = `${n} hoja${n === 1 ? '' : 's'} · ${m.desc || ''}`;

      info.append(nameRow, meta);

      const actions = document.createElement('div');
      actions.className = 'marca-row-actions';

      const btnUp = document.createElement('button');
      btnUp.type = 'button';
      btnUp.className = 'btn btn-sm btn-ghost btn-icon';
      btnUp.textContent = '↑';
      btnUp.title = 'Subir';
      btnUp.disabled = idx === 0;
      btnUp.addEventListener('click', () => moveMarca(idx, -1));

      const btnDown = document.createElement('button');
      btnDown.type = 'button';
      btnDown.className = 'btn btn-sm btn-ghost btn-icon';
      btnDown.textContent = '↓';
      btnDown.title = 'Bajar';
      btnDown.disabled = idx === marcas.length - 1;
      btnDown.addEventListener('click', () => moveMarca(idx, 1));

      const btnEdit = document.createElement('button');
      btnEdit.type = 'button';
      btnEdit.className = 'btn btn-sm btn-ghost';
      btnEdit.textContent = '✏ Editar';
      btnEdit.addEventListener('click', () => openMarcaModal(m.id));

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'btn btn-sm btn-danger';
      btnDel.textContent = '🗑';
      btnDel.title = `Eliminar ${m.nombre}`;
      btnDel.addEventListener('click', () => deleteMarca(m));

      actions.append(btnUp, btnDown, btnEdit, btnDel);
      row.append(logoBox, info, actions);
      frag.appendChild(row);
    });

    adminMarcasList.appendChild(frag);
  }

  async function moveMarca(idx, delta) {
    const marcas = [...catalog.marcas];
    const target = idx + delta;
    if (target < 0 || target >= marcas.length) return;
    const [moved] = marcas.splice(idx, 1);
    marcas.splice(target, 0, moved);
    const ids = marcas.map((m) => m.id);
    try {
      const res = await apiRequest('reorder_marcas', { method: 'POST', json: { ids } });
      catalog = res.catalog;
      renderDashboard();
      showToast('✓ Orden actualizado');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function deleteMarca(marca) {
    const n = Array.isArray(marca.media) ? marca.media.length : 0;
    const msg = `¿Eliminar la marca "${marca.nombre}"${n ? ` y sus ${n} hoja(s)` : ''}? Esta acción no se puede deshacer.`;
    if (!window.confirm(msg)) return;
    try {
      const res = await apiRequest('delete_marca', { method: 'POST', json: { id: marca.id } });
      catalog = res.catalog;
      renderDashboard();
      showToast(`✓ "${marca.nombre}" eliminada`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function getEditingMarca() {
    if (!editingMarcaId) return null;
    return catalog.marcas.find((m) => m.id === editingMarcaId) || null;
  }

  function renderLogoPreview(src) {
    mLogoPreview.replaceChildren();
    if (src) {
      const img = document.createElement('img');
      img.src = src;
      img.alt = 'Vista previa del logo';
      mLogoPreview.appendChild(img);
      btnRemoveLogo.hidden = false;
    } else {
      const span = document.createElement('span');
      span.textContent = 'Sin logo';
      mLogoPreview.appendChild(span);
      btnRemoveLogo.hidden = true;
    }
  }

  function renderModalMedia() {
    const marca = getEditingMarca();
    mMediaGrid.replaceChildren();
    mUploadStatus.hidden = true;

    if (!marca) {
      mMediaCount.textContent = String(pendingNewMediaFiles.length);
      mMediaNote.textContent = pendingNewMediaFiles.length
        ? `${pendingNewMediaFiles.length} hoja(s) listas. Se subirán automáticamente al guardar la marca.`
        : 'Puedes seleccionar hojas ahora (se subirán al guardar la marca) o después de crearla.';
      pendingNewMediaFiles.forEach((file, i) => {
        const card = document.createElement('div');
        card.className = 'img-thumb';
        const wrap = document.createElement('div');
        wrap.className = 'img-thumb-wrap';
        const img = document.createElement('img');
        img.src = URL.createObjectURL(file);
        img.alt = file.name;
        img.onload = () => URL.revokeObjectURL(img.src);
        const num = document.createElement('span');
        num.className = 'img-thumb-num';
        num.textContent = String(i + 1);
        wrap.append(img, num);

        const actions = document.createElement('div');
        actions.className = 'img-thumb-actions';
        actions.style.gridTemplateColumns = '1fr';
        const btnDel = document.createElement('button');
        btnDel.type = 'button';
        btnDel.className = 'btn-del-thumb';
        btnDel.textContent = '✕ Quitar';
        btnDel.addEventListener('click', () => {
          pendingNewMediaFiles.splice(i, 1);
          renderModalMedia();
        });
        actions.appendChild(btnDel);
        card.append(wrap, actions);
        mMediaGrid.appendChild(card);
      });
      return;
    }

    const media = Array.isArray(marca.media) ? marca.media : [];
    mMediaCount.textContent = String(media.length);
    mMediaNote.textContent = 'Puedes agregar varias imágenes a la vez, reordenarlas, reemplazarlas o eliminarlas.';

    if (!media.length) {
      const p = document.createElement('p');
      p.className = 'field-hint';
      p.textContent = 'Esta marca aún no tiene hojas de catálogo.';
      mMediaGrid.appendChild(p);
      return;
    }

    const frag = document.createDocumentFragment();
    media.forEach((item, idx) => {
      const card = document.createElement('div');
      card.className = 'img-thumb';

      const wrap = document.createElement('div');
      wrap.className = 'img-thumb-wrap';
      const img = document.createElement('img');
      img.src = item.src;
      img.alt = item.nombre || `Hoja ${idx + 1}`;
      img.loading = 'lazy';
      const num = document.createElement('span');
      num.className = 'img-thumb-num';
      num.textContent = String(idx + 1);
      wrap.append(img, num);

      const actions = document.createElement('div');
      actions.className = 'img-thumb-actions';

      const btnLeft = document.createElement('button');
      btnLeft.type = 'button';
      btnLeft.textContent = '←';
      btnLeft.title = 'Mover antes';
      btnLeft.disabled = idx === 0;
      btnLeft.addEventListener('click', () => moveMedia(marca.id, idx, idx - 1));

      const btnRight = document.createElement('button');
      btnRight.type = 'button';
      btnRight.textContent = '→';
      btnRight.title = 'Mover después';
      btnRight.disabled = idx === media.length - 1;
      btnRight.addEventListener('click', () => moveMedia(marca.id, idx, idx + 1));

      const btnReplace = document.createElement('button');
      btnReplace.type = 'button';
      btnReplace.textContent = '↻';
      btnReplace.title = 'Reemplazar hoja';
      btnReplace.addEventListener('click', () => {
        replaceMediaIdx = idx;
        mReplaceInput.click();
      });

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'btn-del-thumb';
      btnDel.textContent = '🗑';
      btnDel.title = 'Eliminar hoja';
      btnDel.addEventListener('click', () => deleteMedia(marca.id, idx));

      actions.append(btnLeft, btnRight, btnReplace, btnDel);
      card.append(wrap, actions);
      frag.appendChild(card);
    });
    mMediaGrid.appendChild(frag);
  }

  function openMarcaModal(id = null) {
    editingMarcaId = id;
    pendingLogoFile = null;
    pendingRemoveLogo = false;
    pendingNewMediaFiles = [];

    const marca = id ? catalog.marcas.find((m) => m.id === id) : null;
    marcaModalTitle.textContent = marca ? `Editar marca — ${marca.nombre}` : 'Nueva marca';
    mNombre.value = marca?.nombre || '';
    mColor.value = marca?.color || '#0b3178';
    mDesc.value = marca?.desc || '';
    renderLogoPreview(marca?.logo || null);
    renderModalMedia();

    marcaModal.showModal();
  }

  async function uploadMediaBatches(marcaId, fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const BATCH_SIZE = 5;
    let done = 0;

    mUploadStatus.hidden = false;
    btnAddMedia.disabled = true;

    try {
      for (let i = 0; i < files.length; i += BATCH_SIZE) {
        const chunk = files.slice(i, i + BATCH_SIZE);
        const fd = new FormData();
        fd.append('marca_id', marcaId);

        for (const f of chunk) {
          mUploadStatus.textContent = `Optimizando y subiendo... (${done + 1} de ${files.length})`;
          const opt = await compressImageToWebP(f, 1800, 0.86);
          fd.append('files[]', opt, opt.name);
          done++;
        }

        const res = await apiRequest('upload_media', { method: 'POST', formData: fd });
        catalog = res.catalog;
      }

      renderDashboard();
      renderModalMedia();
      showToast(`✓ ${files.length} hoja(s) agregada(s)`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      mUploadStatus.hidden = true;
      btnAddMedia.disabled = false;
    }
  }

  async function moveMedia(marcaId, from, to) {
    try {
      const res = await apiRequest('reorder_media', {
        method: 'POST',
        json: { marca_id: marcaId, from, to },
      });
      catalog = res.catalog;
      renderDashboard();
      renderModalMedia();
      showToast('✓ Orden de hojas actualizado');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function deleteMedia(marcaId, index) {
    if (!window.confirm(`¿Eliminar la hoja #${index + 1} de este catálogo?`)) return;
    try {
      const res = await apiRequest('delete_media', {
        method: 'POST',
        json: { marca_id: marcaId, index },
      });
      catalog = res.catalog;
      renderDashboard();
      renderModalMedia();
      showToast('✓ Hoja eliminada');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function loadCatalogAndShowDashboard() {
    const data = await apiRequest('catalog');
    catalog = data;
    renderDashboard();
    showPanel(panelDashboard);
  }

  // ── Auth listeners ──
  formSetup.addEventListener('submit', async (e) => {
    e.preventDefault();
    setupError.hidden = true;
    const password = document.getElementById('setup-pass').value;
    const confirm = document.getElementById('setup-confirm').value;
    try {
      const res = await apiRequest('setup', {
        method: 'POST',
        json: { password, confirm },
      });
      csrfToken = res.csrf;
      formSetup.reset();
      await loadCatalogAndShowDashboard();
      showToast('✓ Contraseña creada. Bienvenido al panel');
    } catch (err) {
      setupError.textContent = err.message;
      setupError.hidden = false;
    }
  });

  formLogin.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginError.hidden = true;
    const password = document.getElementById('login-pass').value;
    try {
      const res = await apiRequest('login', {
        method: 'POST',
        json: { password },
      });
      csrfToken = res.csrf;
      formLogin.reset();
      await loadCatalogAndShowDashboard();
      showToast('✓ Sesión iniciada');
    } catch (err) {
      loginError.textContent = err.message;
      loginError.hidden = false;
    }
  });

  btnLogout.addEventListener('click', async () => {
    try {
      await apiRequest('logout', { method: 'POST', json: {} });
    } catch (_) {
      // ignore
    }
    csrfToken = null;
    showPanel(panelLogin);
    showToast('Sesión cerrada');
  });

  // ── Config listener ──
  formConfig.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('update_config', {
        method: 'POST',
        json: { nombre: cfgNombre.value.trim(), slogan: cfgSlogan.value.trim() },
      });
      catalog = res.catalog;
      renderDashboard();
      showToast('✓ Configuración guardada');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // ── Banners listeners ──
  [0, 1].forEach((idx) => {
    document.getElementById(`banner-slot-${idx}`).addEventListener('click', () => {
      activeBannerIdx = idx;
      bannerFileInput.click();
    });
  });

  bannerFileInput.addEventListener('change', async () => {
    const file = bannerFileInput.files?.[0];
    bannerFileInput.value = '';
    if (!file) return;
    try {
      showToast('Optimizando y subiendo banner...');
      const opt = await compressImageToWebP(file, 1800, 0.86);
      const fd = new FormData();
      fd.append('index', String(activeBannerIdx));
      fd.append('file', opt, opt.name);
      const res = await apiRequest('update_banner', { method: 'POST', formData: fd });
      catalog = res.catalog;
      renderDashboard();
      showToast(`✓ Banner ${activeBannerIdx + 1} actualizado`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // ── Backup listener ──
  btnBackup.addEventListener('click', () => {
    window.location.href = `${API_URL}?action=export_backup`;
  });

  // ── Marca modal listeners ──
  btnNewMarca.addEventListener('click', () => openMarcaModal(null));
  btnCloseMarca.addEventListener('click', () => marcaModal.close());
  btnDoneMarca.addEventListener('click', () => marcaModal.close());

  btnPickLogo.addEventListener('click', () => mLogoInput.click());
  mLogoInput.addEventListener('change', () => {
    const file = mLogoInput.files?.[0];
    mLogoInput.value = '';
    if (!file) return;
    pendingLogoFile = file;
    pendingRemoveLogo = false;
    const objUrl = URL.createObjectURL(file);
    renderLogoPreview(objUrl);
  });

  btnRemoveLogo.addEventListener('click', () => {
    pendingLogoFile = null;
    pendingRemoveLogo = true;
    renderLogoPreview(null);
  });

  formMarca.addEventListener('submit', async (e) => {
    e.preventDefault();
    const isNew = !editingMarcaId;
    btnSaveMarca.disabled = true;
    try {
      const fd = new FormData();
      if (editingMarcaId) fd.append('id', editingMarcaId);
      fd.append('nombre', mNombre.value.trim());
      fd.append('color', mColor.value);
      fd.append('desc', mDesc.value.trim());
      if (pendingRemoveLogo) fd.append('remove_logo', '1');
      if (pendingLogoFile) {
        const optLogo = await compressImageToWebP(pendingLogoFile, 800, 0.88);
        fd.append('logo', optLogo, optLogo.name);
      }

      const res = await apiRequest('save_marca', { method: 'POST', formData: fd });
      catalog = res.catalog;
      editingMarcaId = res.marca.id;
      pendingLogoFile = null;
      pendingRemoveLogo = false;
      marcaModalTitle.textContent = `Editar marca — ${res.marca.nombre}`;
      renderLogoPreview(res.marca.logo || null);
      renderDashboard();
      showToast(isNew ? '✓ Marca creada' : '✓ Marca actualizada');

      if (pendingNewMediaFiles.length > 0) {
        const toUpload = [...pendingNewMediaFiles];
        pendingNewMediaFiles = [];
        await uploadMediaBatches(editingMarcaId, toUpload);
      } else {
        renderModalMedia();
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btnSaveMarca.disabled = false;
    }
  });

  btnAddMedia.addEventListener('click', () => mMediaInput.click());
  mMediaInput.addEventListener('change', async () => {
    const files = Array.from(mMediaInput.files || []);
    mMediaInput.value = '';
    if (!files.length) return;
    if (!editingMarcaId) {
      pendingNewMediaFiles.push(...files);
      renderModalMedia();
      return;
    }
    await uploadMediaBatches(editingMarcaId, files);
  });

  mReplaceInput.addEventListener('change', async () => {
    const file = mReplaceInput.files?.[0];
    mReplaceInput.value = '';
    if (!file || !editingMarcaId || replaceMediaIdx < 0) return;
    try {
      showToast('Reemplazando hoja...');
      const opt = await compressImageToWebP(file, 1800, 0.86);
      const fd = new FormData();
      fd.append('marca_id', editingMarcaId);
      fd.append('index', String(replaceMediaIdx));
      fd.append('file', opt, opt.name);
      const res = await apiRequest('replace_media', { method: 'POST', formData: fd });
      catalog = res.catalog;
      renderDashboard();
      renderModalMedia();
      showToast('✓ Hoja reemplazada');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      replaceMediaIdx = -1;
    }
  });

  // ── Change password modal ──
  btnOpenPass.addEventListener('click', () => {
    formPassword.reset();
    cpError.hidden = true;
    passwordModal.showModal();
  });
  btnClosePass.addEventListener('click', () => passwordModal.close());
  btnCancelPass.addEventListener('click', () => passwordModal.close());

  formPassword.addEventListener('submit', async (e) => {
    e.preventDefault();
    cpError.hidden = true;
    try {
      await apiRequest('change_password', {
        method: 'POST',
        json: {
          current_password: document.getElementById('cp-current').value,
          new_password: document.getElementById('cp-new').value,
          confirm: document.getElementById('cp-confirm').value,
        },
      });
      passwordModal.close();
      showToast('✓ Contraseña actualizada');
    } catch (err) {
      cpError.textContent = err.message;
      cpError.hidden = false;
    }
  });

  // ── Init ──
  async function init() {
    showPanel(panelLoading);
    try {
      const status = await apiRequest('auth_status');
      if (status.needs_setup) {
        showPanel(panelSetup);
      } else if (status.authenticated) {
        csrfToken = status.csrf;
        await loadCatalogAndShowDashboard();
      } else {
        showPanel(panelLogin);
      }
    } catch (err) {
      panelLoading.querySelector('.auth-muted').textContent =
        `No se pudo conectar con api.php (${err.message}). Verifica que esté desplegado en un servidor con PHP.`;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
