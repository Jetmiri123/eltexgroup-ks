(function () {
  const TOKEN_KEY = 'eltex_admin_token';

  const loginScreen = document.getElementById('login-screen');
  const app = document.getElementById('app');
  const loginForm = document.getElementById('login-form');
  const loginError = document.getElementById('login-error');
  const logoutBtn = document.getElementById('logout-btn');
  const productsTable = document.getElementById('products-table');
  const postsTable = document.getElementById('posts-table');
  const productSearch = document.getElementById('product-search');
  const productCategoryPicker = document.getElementById('product-category-filter');
  const productFilterMeta = document.getElementById('product-filter-meta');
  const postSearch = document.getElementById('post-search');
  const orderSearch = document.getElementById('order-search');
  const orderStatusFilter = document.getElementById('order-status-filter');
  const orderPaymentFilter = document.getElementById('order-payment-filter');
  const ordersTable = document.getElementById('orders-table');
  const ordersHistoryBtn = document.getElementById('orders-history-btn');
  const ordersHistoryNote = document.getElementById('orders-history-note');
  const submissionSearch = document.getElementById('submission-search');
  const submissionTypeFilter = document.getElementById('submission-type-filter');
  const submissionStatusFilter = document.getElementById('submission-status-filter');
  const submissionsTable = document.getElementById('submissions-table');
  const userSearch = document.getElementById('user-search');
  const userStatusFilter = document.getElementById('user-status-filter');
  const usersTable = document.getElementById('users-table');
  const requestTitleInput = document.getElementById('request-title');
  const requestBodyInput = document.getElementById('request-body');
  const addRequestBtn = document.getElementById('add-request-btn');
  const requestStatusFilter = document.getElementById('request-status-filter');
  const requestsList = document.getElementById('requests-list');
  const editorDialog = document.getElementById('editor-dialog');
  const editorForm = document.getElementById('editor-form');
  const editorTitle = document.getElementById('editor-title');
  const editorFields = document.getElementById('editor-fields');
  const deleteItemBtn = document.getElementById('delete-item-btn');
  const toast = document.getElementById('toast');
  const loginSubmitBtn = loginForm.querySelector('button[type="submit"]');
  const editorSubmitBtn = editorForm.querySelector('button[type="submit"]');

  let productsData = { products: [], categories: [] };
  let postsData = [];
  let ordersData = [];
  let ordersHistoryView = false;
  let submissionsData = [];
  let usersData = [];
  let requestsData = [];
  let editorMode = null;
  let editorIndex = -1;
  let editorProductId = null;
  let richEditors = {};
  let selectedProductCategorySlug = '';
  let orderAddPicked = null;

  function token() {
    return localStorage.getItem(TOKEN_KEY) || '';
  }

  function setToken(value) {
    if (value) localStorage.setItem(TOKEN_KEY, value);
    else localStorage.removeItem(TOKEN_KEY);
  }

  async function api(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (token()) headers.Authorization = 'Bearer ' + token();
    const res = await fetch(path, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      const isLogin = path === '/api/login';
      if (!isLogin && token()) {
        setToken('');
        app.hidden = true;
        loginScreen.hidden = false;
        throw new Error('Sesioni skadoi. Kyçuni përsëri.');
      }
      throw new Error(data.error || 'Gabim serveri');
    }
    if (!res.ok) throw new Error(data.error || 'Gabim serveri');
    return data;
  }

  function showToast(message) {
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      toast.hidden = true;
    }, 2800);
  }

  function decodeHtml(text) {
    const el = document.createElement('textarea');
    el.innerHTML = text || '';
    return el.value;
  }

  function escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function htmlToPlainText(html) {
    const div = document.createElement('div');
    div.innerHTML = html || '';
    return div.textContent.replace(/\u00a0/g, ' ').replace(/\s+\n/g, '\n').trim();
  }

  function plainTextToRichHtml(text) {
    if (!text) return '';
    if (/<[^>]+>/.test(text)) return text;

    const lines = String(text).split('\n').map((line) => line.trim());
    const parts = [];
    let index = 0;

    while (index < lines.length) {
      while (index < lines.length && !lines[index]) index += 1;
      if (index >= lines.length) break;

      if (/^[•\-–*]\s/.test(lines[index])) {
        const items = [];
        while (index < lines.length) {
          while (index < lines.length && !lines[index]) index += 1;
          if (index >= lines.length || !/^[•\-–*]\s/.test(lines[index])) break;
          items.push(lines[index].replace(/^[•\-–*]\s*/, ''));
          index += 1;
        }
        parts.push(
          '<ul>' +
            items.map((item) => '<li>' + escapeHtml(item) + '</li>').join('') +
            '</ul>'
        );
        continue;
      }

      const paragraph = [];
      while (index < lines.length && lines[index] && !/^[•\-–*]\s/.test(lines[index])) {
        paragraph.push(lines[index]);
        index += 1;
      }
      parts.push('<p>' + escapeHtml(paragraph.join(' ')) + '</p>');
    }

    return parts.join('');
  }

  function richContentForEditor(item, field) {
    const htmlValue = item[field + '_html'] || '';
    if (htmlValue && /<[^>]+>/.test(htmlValue)) return htmlValue;
    return plainTextToRichHtml(item[field] || '');
  }

  function emptyRow(colspan, message) {
    return `<tr><td colspan="${colspan}" class="table-empty">${escapeHtml(message)}</td></tr>`;
  }

  function splitCsv(value) {
    return String(value || '')
      .split(/,\s*/)
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  // Keep empty slots so each code stays aligned with its variant.
  function splitCsvKeepEmpty(value) {
    if (value == null || value === '') return [];
    return String(value).split(',').map((entry) => entry.trim());
  }

  function isKodAttribute(attr) {
    const name = String(attr && attr.name ? attr.name : '').trim();
    return /^kodi$/i.test(name) || /^kodi\b/i.test(name);
  }

  function parseAdminVariantState(product) {
    const attrs = (product.attributes || []).filter(
      (attr) => attr && String(attr.name || '').trim() && String(attr.value || '').trim()
    );
    const prices = product.variant_prices && typeof product.variant_prices === 'object' ? product.variant_prices : {};
    const images = product.variant_images && typeof product.variant_images === 'object' ? product.variant_images : {};
    const priceKeys = Object.keys(prices).filter(Boolean);
    const imageKeys = Object.keys(images).filter(Boolean);
    const storedName = decodeHtml(String(product.variant_attribute || '')).trim();

    const nonKod = attrs.filter((attr) => !isKodAttribute(attr));
    const kodAttr = attrs.find(isKodAttribute) || null;

    const priority = [
      /seksioni|vrima|bulonit|papuç|papuqe|madh/i,
      /modeli|tipi|dimension/i,
      /diametri|diameter|montimit/i,
    ];

    let primary =
      (storedName &&
        nonKod.find((attr) => decodeHtml(String(attr.name || '')).trim() === storedName)) ||
      null;

    if (!primary) {
      priority.some((pattern) => {
        const match = nonKod.find(
          (attr) => pattern.test(String(attr.name || '')) && splitCsv(attr.value).length >= 1
        );
        if (match) {
          primary = match;
          return true;
        }
        return false;
      });
    }

    if (!primary) {
      primary =
        nonKod.find((attr) => splitCsv(attr.value).length >= 2) ||
        nonKod.find((attr) => splitCsv(attr.value).length >= 1) ||
        null;
    }

    let attributeName = decodeHtml((primary && primary.name) || storedName || '');
    let valuesStr = primary ? String(primary.value || '') : '';

    if (!splitCsv(valuesStr).length && (priceKeys.length || imageKeys.length)) {
      valuesStr = (priceKeys.length ? priceKeys : imageKeys).join(', ');
      if (!attributeName) attributeName = storedName || 'Varianti';
    }

    const values = splitCsv(valuesStr);
    const kodList = kodAttr ? splitCsvKeepEmpty(kodAttr.value) : [];
    const kodMap = {};
    values.forEach((value, index) => {
      kodMap[value] = kodList[index] || '';
    });

    return {
      attributeName,
      values: valuesStr,
      kods: kodAttr ? kodAttr.value : '',
      kodMap,
      prices,
      images,
      otherAttributes: attrs.filter((attr) => attr !== primary && attr !== kodAttr),
    };
  }

  function variantPriceFieldsHtml(state, basePrice) {
    const values = splitCsv(state.values);
    if (!values.length) return '';

    const kodList = Array.isArray(state.kodList) ? state.kodList : splitCsvKeepEmpty(state.kods || '');
    const kodMap = state.kodMap || {};

    const images = state.images || {};

    const rows = values
      .map((value, index) => {
        const price = state.prices[value] != null ? state.prices[value] : basePrice;
        const kod =
          kodMap[value] != null && kodMap[value] !== undefined
            ? kodMap[value]
            : kodList[index] || '';
        const imageUrl = images[value] || '';
        const safeValue = escapeHtml(value);
        const safeImage = escapeHtml(imageUrl);
        return `<div class="variant-price-row">
          <span class="variant-price-label">${safeValue}</span>
          <input type="text" data-variant-kod="${safeValue}" value="${escapeHtml(kod)}" placeholder="p.sh. AL-16">
          <input type="number" step="0.01" min="0" data-variant-price="${safeValue}" value="${Number(price || 0).toFixed(2)}" placeholder="0.00">
          <div class="variant-photo">
            <input type="hidden" data-variant-image="${safeValue}" value="${safeImage}">
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-variant-file hidden>
            <button type="button" class="variant-photo-pick${imageUrl ? ' has-image' : ''}" data-variant-photo-pick title="${imageUrl ? 'Ndrysho foton' : 'Ngarko foto'}">
              ${imageUrl ? `<img src="${safeImage}" alt="">` : '<span>Foto</span>'}
            </button>
            ${imageUrl ? '<button type="button" class="variant-photo-clear" data-variant-photo-clear aria-label="Hiq foton">×</button>' : ''}
          </div>
        </div>`;
      })
      .join('');

    return `<div class="variant-prices-editor" data-variant-prices-editor>
      <label>Kodi, çmimi dhe foto për secilin variant</label>
      <div class="variant-price-grid-header" aria-hidden="true">
        <span>Varianti</span>
        <span>Kodi</span>
        <span>Çmimi (EUR)</span>
        <span>Foto</span>
      </div>
      <div class="variant-price-grid">${rows}</div>
      <p class="field-hint">Shkruani kodin dhe çmimin për çdo variant. Fotoja është opsionale — nëse mungon, përdoret fotoja kryesore e produktit.</p>
    </div>`;
  }

  function bindVariantPriceEditor(container) {
    const valuesInput = container.querySelector('[name="variant_values"]');
    const basePriceInput = container.querySelector('[name="price"]');
    if (!valuesInput || valuesInput.dataset.variantBound === '1') return;
    valuesInput.dataset.variantBound = '1';

    const refreshVariantPrices = () => {
      const editor = container.querySelector('[data-variant-prices-editor]');
      if (!editor) return;
      const state = { values: valuesInput.value, prices: {}, kodMap: {}, images: {} };
      editor.querySelectorAll('[data-variant-price]').forEach((input) => {
        state.prices[input.dataset.variantPrice] = Number(input.value) || 0;
      });
      editor.querySelectorAll('[data-variant-kod]').forEach((input) => {
        state.kodMap[input.dataset.variantKod] = input.value.trim();
      });
      editor.querySelectorAll('[data-variant-image]').forEach((input) => {
        const url = input.value.trim();
        if (url) state.images[input.dataset.variantImage] = url;
      });
      editor.outerHTML = variantPriceFieldsHtml(state, Number(basePriceInput?.value) || 0);
    };

    valuesInput.addEventListener('input', refreshVariantPrices);
    if (basePriceInput) basePriceInput.addEventListener('input', refreshVariantPrices);

    if (container.dataset.variantPhotosBound === '1') return;
    container.dataset.variantPhotosBound = '1';

    container.addEventListener('click', (event) => {
      const pick = event.target.closest('[data-variant-photo-pick]');
      if (pick) {
        const fileInput = pick.parentElement.querySelector('[data-variant-file]');
        if (fileInput) fileInput.click();
        return;
      }
      const clear = event.target.closest('[data-variant-photo-clear]');
      if (!clear) return;
      const hidden = clear.parentElement.querySelector('[data-variant-image]');
      if (hidden) hidden.value = '';
      const valuesField = container.querySelector('[name="variant_values"]');
      if (valuesField) valuesField.dispatchEvent(new Event('input'));
    });

    container.addEventListener('change', async (event) => {
      const fileInput = event.target.closest('[data-variant-file]');
      if (!fileInput || !fileInput.files || !fileInput.files[0]) return;
      const hidden = fileInput.parentElement.querySelector('[data-variant-image]');
      const key = hidden ? hidden.dataset.variantImage : '';
      const file = fileInput.files[0];
      try {
        const url = await uploadImageFile(file);
        const current = [...container.querySelectorAll('[data-variant-image]')].find(
          (input) => input.dataset.variantImage === key
        );
        if (current) current.value = url;
        const valuesField = container.querySelector('[name="variant_values"]');
        if (valuesField) valuesField.dispatchEvent(new Event('input'));
        showToast('Fotoja e variantit u ngarkua');
      } catch (err) {
        showToast(err.message || 'Ngarkimi dështoi');
      } finally {
        fileInput.value = '';
      }
    });
  }

  function readVariantPricesFromEditor() {
    const prices = {};
    editorFields.querySelectorAll('[data-variant-price]').forEach((input) => {
      prices[input.dataset.variantPrice] = Number(input.value) || 0;
    });
    return prices;
  }

  function readVariantImagesFromEditor() {
    const images = {};
    editorFields.querySelectorAll('[data-variant-image]').forEach((input) => {
      const url = input.value.trim();
      if (url) images[input.dataset.variantImage] = url;
    });
    return images;
  }

  function readVariantKodsFromEditor(values) {
    const kodMap = {};
    editorFields.querySelectorAll('[data-variant-kod]').forEach((input) => {
      kodMap[input.dataset.variantKod] = input.value.trim();
    });
    return values.map((value) => kodMap[value] || '');
  }

  function buildAttributesFromEditor(existing, data) {
    const attrName = String(data.variant_attribute || '').trim();
    const values = splitCsv(data.variant_values);
    const preserved = (existing.attributes || []).filter((attr) => {
      const name = String(attr.name || '').trim();
      if (!name) return false;
      if (attrName && decodeHtml(name) === attrName) return false;
      if (isKodAttribute(attr)) return false;
      return true;
    });

    const next = [...preserved];
    if (attrName && values.length) {
      next.unshift({ name: attrName, value: values.join(', ') });
      const kods = readVariantKodsFromEditor(values);
      if (kods.some(Boolean)) {
        next.push({ name: 'Kodi', value: kods.join(', ') });
      }
    }
    return next;
  }

  function productThumb(image, alt) {
    if (image) {
      return `<img src="${escapeHtml(image)}" alt="${escapeHtml(alt)}" class="table-thumb" loading="lazy">`;
    }
    return '<div class="table-thumb placeholder">—</div>';
  }

  function categoryNames(selected) {
    const cats = (productsData.categories || []).map((c) => c.name).filter(Boolean);
    const fromProducts = productsData.products.map((p) => p.cat).filter(Boolean);
    const unique = [...new Set([...cats, ...fromProducts].map((name) => decodeHtml(name).trim()))].filter(Boolean);
    const selectedDecoded = decodeHtml(selected || '').trim();
    if (selectedDecoded && !unique.includes(selectedDecoded)) {
      unique.push(selectedDecoded);
    }
    return unique.sort((a, b) => a.localeCompare(b, 'sq'));
  }

  function categoryField(name, label, selected) {
    const selectedValue = decodeHtml(selected || '').trim();
    const options = categoryNames(selected)
      .map((cat) => {
        const isSelected = cat === selectedValue ? ' selected' : '';
        return `<option value="${escapeHtml(cat)}"${isSelected}>${escapeHtml(cat)}</option>`;
      })
      .join('');

    return `<div class="full">
      <label for="${name}">${escapeHtml(label)}</label>
      <select name="${name}" id="${name}" required>
        <option value="" disabled${selectedValue ? '' : ' selected'}>Zgjidhni kategorinë...</option>
        ${options}
      </select>
    </div>`;
  }

  function imageUploadField(currentUrl, label) {
    const fieldLabel = label || 'Imazhi';
    const safeUrl = escapeHtml(currentUrl || '');
    return `<div class="full image-upload" data-image-upload>
      <label>${escapeHtml(fieldLabel)}</label>
      <div class="image-dropzone${currentUrl ? ' has-image' : ''}" data-dropzone>
        <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-file-input>
        <div class="image-dropzone-content" data-dropzone-empty${currentUrl ? ' hidden' : ''}>
          <div class="image-dropzone-icon">📷</div>
          <p class="image-dropzone-title">Tërhiqni imazhin këtu</p>
          <p class="image-dropzone-sub">ose klikoni për të ngarkuar · PNG, JPG, WEBP · max 2MB</p>
        </div>
        <div class="image-preview-wrap"${currentUrl ? '' : ' hidden'} data-preview-wrap>
          <img src="${safeUrl}" alt="" class="image-preview" data-preview>
          <div class="image-preview-actions">
            <button type="button" class="btn ghost small" data-change-image>Ndrysho</button>
            <button type="button" class="btn ghost small" data-remove-image>Hiq</button>
          </div>
        </div>
        <p class="upload-progress" hidden data-upload-status></p>
      </div>
      <div class="image-url-row">
        <!-- type=text: uploads produce relative URLs (/media/...) that fail type=url
             validation, silently blocking form submit from a hidden field. -->
        <input type="text" name="image" value="${safeUrl}" placeholder="https://..." data-image-url>
        <button type="button" class="btn ghost small image-url-toggle" data-toggle-url>URL</button>
      </div>
      <p class="field-hint">Ngarkoni një foto ose vendosni linkun e imazhit.</p>
    </div>`;
  }

  function bindImageUpload(container) {
    const root = container.querySelector('[data-image-upload]');
    if (!root) return;

    const dropzone = root.querySelector('[data-dropzone]');
    const fileInput = root.querySelector('[data-file-input]');
    const urlInput = root.querySelector('[data-image-url]');
    const preview = root.querySelector('[data-preview]');
    const previewWrap = root.querySelector('[data-preview-wrap]');
    const emptyState = root.querySelector('[data-dropzone-empty]');
    const statusEl = root.querySelector('[data-upload-status]');
    const changeBtn = root.querySelector('[data-change-image]');
    const removeBtn = root.querySelector('[data-remove-image]');
    const toggleUrlBtn = root.querySelector('[data-toggle-url]');

    let urlRowVisible = Boolean(urlInput.value.trim());

    function setPreview(url) {
      urlInput.value = url || '';
      if (url) {
        preview.src = url;
        previewWrap.hidden = false;
        emptyState.hidden = true;
        dropzone.classList.add('has-image');
      } else {
        preview.removeAttribute('src');
        previewWrap.hidden = true;
        emptyState.hidden = false;
        dropzone.classList.remove('has-image');
      }
    }

    function syncUrlRow() {
      urlInput.parentElement.hidden = !urlRowVisible;
      toggleUrlBtn.textContent = urlRowVisible ? 'Fshih URL' : 'URL';
    }

    syncUrlRow();

    toggleUrlBtn.addEventListener('click', () => {
      urlRowVisible = !urlRowVisible;
      syncUrlRow();
    });

    changeBtn.addEventListener('click', () => fileInput.click());

    removeBtn.addEventListener('click', () => {
      fileInput.value = '';
      setPreview('');
    });

    urlInput.addEventListener('input', () => {
      const url = urlInput.value.trim();
      if (url) setPreview(url);
    });

    async function handleFile(file) {
      statusEl.hidden = false;
      statusEl.textContent = 'Duke ngarkuar...';
      try {
        const url = await uploadImageFile(file);
        setPreview(url);
        showToast('Imazhi u ngarkua');
      } catch (err) {
        showToast(err.message || 'Ngarkimi dështoi');
      } finally {
        statusEl.hidden = true;
        statusEl.textContent = '';
        fileInput.value = '';
      }
    }

    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      if (file) handleFile(file);
    });

    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });

    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('dragover');
    });

    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      const file = e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleFile(file);
    });
  }

  async function uploadImageFile(file) {
    if (!file || !file.type.startsWith('image/')) {
      throw new Error('Zgjidhni një imazh të vlefshëm (PNG, JPG, WEBP)');
    }
    if (file.size > 2 * 1024 * 1024) {
      throw new Error('Imazhi duhet të jetë nën 2MB');
    }

    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);

    const result = await api('/api/upload', {
      method: 'POST',
      body: JSON.stringify({
        data: btoa(binary),
        filename: file.name,
        contentType: file.type,
      }),
    });

    return result.url;
  }

  function isEmptyRichHtml(html) {
    const text = String(html || '')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .trim();
    return !text;
  }

  function richField(name, label, opts = {}) {
    const tallClass = opts.tall ? ' rich-tall' : '';
    const hint = opts.hint
      ? `<p class="field-hint">${escapeHtml(opts.hint)}</p>`
      : '<p class="field-hint">Përdorni Enter për rreshta të rinj dhe butonin e listës për pikat (•).</p>';
    return `<div class="full rich-field${tallClass}">
      <label>${escapeHtml(label)}</label>
      <div data-rich-editor="${escapeHtml(name)}"></div>
      ${hint}
    </div>`;
  }

  function resetRichEditors() {
    richEditors = {};
  }

  function initRichEditors(container, values) {
    resetRichEditors();
    if (typeof Quill === 'undefined') return;

    container.querySelectorAll('[data-rich-editor]').forEach((el) => {
      const name = el.dataset.richEditor;

      const quill = new Quill(el, {
        theme: 'snow',
        placeholder: 'Shkruani këtu...',
        modules: {
          toolbar: {
            container: [
              [{ header: [2, 3, false] }],
              ['bold', 'italic', 'underline'],
              [{ list: 'ordered' }, { list: 'bullet' }],
              ['link', 'image'],
              ['clean'],
            ],
            handlers: {
              image: function handleEditorImage() {
                const input = document.createElement('input');
                input.type = 'file';
                input.accept = 'image/jpeg,image/png,image/webp,image/gif';
                input.onchange = async () => {
                  const file = input.files && input.files[0];
                  if (!file) return;
                  try {
                    const url = await uploadImageFile(file);
                    const range = quill.getSelection(true);
                    quill.insertEmbed(range.index, 'image', url);
                    quill.setSelection(range.index + 1);
                    showToast('Imazhi u shtua');
                  } catch (err) {
                    showToast(err.message || 'Ngarkimi dështoi');
                  }
                };
                input.click();
              },
            },
          },
        },
      });

      const html = values[name] || '';
      if (html) {
        quill.clipboard.dangerouslyPasteHTML(html);
      }

      richEditors[name] = quill;
    });
  }

  function setBusy(button, busy, busyLabel) {
    if (!button) return;
    if (!button.dataset.defaultLabel) button.dataset.defaultLabel = button.textContent;
    button.disabled = busy;
    if (button.tagName === 'INPUT') {
      button.value = busy ? busyLabel : button.dataset.defaultLabel;
    } else {
      button.textContent = busy ? busyLabel : button.dataset.defaultLabel;
    }
  }

  function slugify(text) {
    return String(text || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80);
  }

  const pageTitle = document.getElementById('page-title');

  const TAB_LABELS = {
    products: 'Produktet',
    posts: 'Blog B2B',
    orders: 'Porositë',
    submissions: 'Mesazhet',
    users: 'Përdoruesit',
    requests: 'Kërkesat',
  };

  function setBadge(id, value) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = value > 0 ? String(value) : '';
  }

  function switchTab(name) {
    document.querySelectorAll('.sidebar-link').forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.tab === name);
    });
    document.getElementById('panel-products').hidden = name !== 'products';
    document.getElementById('panel-posts').hidden = name !== 'posts';
    document.getElementById('panel-orders').hidden = name !== 'orders';
    document.getElementById('panel-submissions').hidden = name !== 'submissions';
    document.getElementById('panel-users').hidden = name !== 'users';
    document.getElementById('panel-requests').hidden = name !== 'requests';
    if (pageTitle) pageTitle.textContent = TAB_LABELS[name] || 'Admin';
  }

  function formatOrderDate(value) {
    if (!value) return '';
    try {
      return new Date(value).toLocaleString('sq-AL');
    } catch {
      return value;
    }
  }

  function orderStatusLabel(status) {
    const map = {
      new: 'E re',
      processing: 'Në përpunim',
      done: 'Përfunduar',
      cancelled: 'Anuluar',
    };
    return map[status] || status;
  }

  function orderPaymentLabel(payment) {
    const map = {
      unpaid: 'E pa paguar',
      paid: 'E paguar',
      balance: 'Mbetje',
    };
    return map[payment] || 'E pa paguar';
  }

  function normalizeOrderPayment(order) {
    if (order.status === 'paid') {
      order.payment = 'paid';
      order.status = 'new';
    } else if (order.status === 'unpaid_balance') {
      order.payment = 'balance';
      order.status = 'new';
    }
    if (!order.payment) order.payment = 'unpaid';
    return order;
  }

  function isHistoryOrder(order) {
    return !!(order && order.history);
  }

  function renderOrders() {
    ordersData.forEach(normalizeOrderPayment);
    const q = orderSearch.value.trim().toLowerCase();
    const status = orderStatusFilter.value;
    const payment = orderPaymentFilter ? orderPaymentFilter.value : '';
    const historyOrders = ordersData.filter(isHistoryOrder);
    const activeOrders = ordersData.filter((order) => !isHistoryOrder(order));
    const source = ordersHistoryView ? historyOrders : activeOrders;
    const rows = source.filter((order) => {
      if (status && order.status !== status) return false;
      if (payment && (order.payment || 'unpaid') !== payment) return false;
      if (!q) return true;
      const hay = [
        order.id,
        order.customer && order.customer.name,
        order.customer && order.customer.email,
        order.customer && order.customer.phone,
        order.customer && order.customer.company,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    const newCount = activeOrders.filter((order) => order.status === 'new').length;
    setBadge('orders-count', newCount || activeOrders.length);

    if (ordersHistoryBtn) {
      ordersHistoryBtn.textContent = ordersHistoryView
        ? 'Porositë'
        : 'Histori' + (historyOrders.length ? ' (' + historyOrders.length + ')' : '');
      ordersHistoryBtn.classList.toggle('is-on', ordersHistoryView);
    }
    if (ordersHistoryNote) {
      ordersHistoryNote.hidden = !ordersHistoryView;
      ordersHistoryNote.textContent = ordersHistoryView
        ? 'Këtu qëndrojnë porositë më të vjetra se 30 ditë dhe ato që i heq nga lista kryesore. Fshi këtu i fshin përgjithmonë.'
        : '';
    }

    const emptyText = ordersHistoryView
      ? source.length
        ? 'Asnjë porosi nuk përputhet me kërkimin.'
        : 'Historia është bosh.'
      : source.length
        ? 'Asnjë porosi nuk përputhet me kërkimin.'
        : 'Ende nuk ka porosi aktive.';

    ordersTable.innerHTML = rows.length
      ? rows
          .map((order) => {
            const itemCount = (order.items || []).reduce((sum, item) => sum + item.qty, 0);
            const customer = order.customer || {};
            return `
        <tr>
          <td>${escapeHtml(formatOrderDate(order.createdAt))}</td>
          <td>
            <strong>${escapeHtml(customer.name)}</strong><br>
            <span class="muted-inline">${escapeHtml(customer.email)}</span>
          </td>
          <td>${itemCount} copë</td>
          <td>€${Number(order.total || 0).toFixed(2)}</td>
          <td><span class="status-badge status-${escapeHtml(order.status || 'new')}">${escapeHtml(orderStatusLabel(order.status))}</span></td>
          <td><span class="status-badge status-${escapeHtml(order.payment || 'unpaid')}">${escapeHtml(orderPaymentLabel(order.payment))}</span></td>
          <td class="table-actions">
            <button type="button" class="btn ghost small" data-view-order="${escapeHtml(order.id)}">Shiko</button>
            <button type="button" class="btn danger small" data-delete-order="${escapeHtml(order.id)}">Fshi</button>
          </td>
        </tr>`;
          })
          .join('')
      : emptyRow(7, emptyText);
  }

  function normalizeOrderQty(value) {
    const qty = parseInt(String(value == null ? 1 : value).trim(), 10);
    if (!Number.isFinite(qty) || qty < 1) return 1;
    return Math.min(999, qty);
  }

  function parsePrice(value) {
    const raw = String(value == null ? '' : value)
      .trim()
      .replace(/\s/g, '')
      .replace(',', '.');
    if (!raw || raw === '.' || raw === '-') return 0;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return 0;
    return n;
  }

  function refreshOrderTotalsPreview(options) {
    const commit = !!(options && options.commit);
    let total = 0;
    editorFields.querySelectorAll('[data-order-item-row]').forEach((row) => {
      if (row.hidden) return;
      const qtyInput = row.querySelector('[data-order-qty]');
      const priceInput = row.querySelector('[data-order-price]');
      const price = parsePrice(priceInput ? priceInput.value : row.dataset.price);
      row.dataset.price = String(price);
      const qty = normalizeOrderQty(qtyInput && qtyInput.value);
      if (commit && qtyInput) qtyInput.value = String(qty);
      if (commit && priceInput) priceInput.value = price.toFixed(2);
      const lineTotal = Math.round(price * qty * 100) / 100;
      total += lineTotal;
      const lineEl = row.querySelector('[data-order-line-total]');
      if (lineEl) lineEl.textContent = '€' + lineTotal.toFixed(2);
    });
    const totalEl = editorFields.querySelector('[data-order-total]');
    if (totalEl) totalEl.textContent = '€' + (Math.round(total * 100) / 100).toFixed(2);
  }

  function orderItemRowHtml(item, index, options) {
    const opts = options || {};
    const qty = normalizeOrderQty(item.qty);
    const price = Number(item.price) || 0;
    const lineTotal = Math.round(price * qty * 100) / 100;
    const kod = item.kod || orderItemKod(item);
    const extraAttrs = opts.isNew
      ? ' data-new="1"' +
        ' data-product-id="' +
        escapeHtml(String(item.id || '')) +
        '"' +
        ' data-slug="' +
        escapeHtml(String(item.slug || '')) +
        '"' +
        ' data-name="' +
        escapeHtml(String(item.name || '')) +
        '"' +
        ' data-cat="' +
        escapeHtml(String(item.cat || '')) +
        '"' +
        ' data-variant="' +
        escapeHtml(String(item.variant || '')) +
        '"' +
        ' data-variant-kod="' +
        escapeHtml(String(item.variantKod || '')) +
        '"'
      : '';
    return (
      '<tr data-order-item-row data-price="' +
      escapeHtml(String(price)) +
      '" data-item-index="' +
      index +
      '"' +
      extraAttrs +
      '><td>' +
      escapeHtml(item.name) +
      (kod
        ? ' <span class="muted-inline order-item-kod">' + escapeHtml(kod) + '</span>'
        : '') +
      '</td><td>' +
      '<div class="order-qty-controls">' +
      '<button type="button" class="order-qty-btn" data-order-qty-minus="' +
      index +
      '" aria-label="Zvogëlo">−</button>' +
      '<input type="number" class="order-qty-input" data-order-qty="' +
      index +
      '" value="' +
      qty +
      '" min="1" max="999" inputmode="numeric" aria-label="Sasia">' +
      '<button type="button" class="order-qty-btn" data-order-qty-plus="' +
      index +
      '" aria-label="Rrit">+</button>' +
      '</div></td><td>' +
      '<div class="order-price-wrap">' +
      '<span class="order-price-prefix">€</span>' +
      '<input type="text" class="order-price-input" data-order-price="' +
      index +
      '" value="' +
      price.toFixed(2) +
      '" inputmode="decimal" autocomplete="off" aria-label="Çmimi">' +
      '</div></td><td data-order-line-total>€' +
      lineTotal.toFixed(2) +
      '</td><td>' +
      '<button type="button" class="btn danger small" data-order-remove="' +
      index +
      '" aria-label="Hiq produktin">Hiq</button>' +
      '</td></tr>'
    );
  }

  function nextOrderRowIndex() {
    let max = -1;
    editorFields.querySelectorAll('[data-order-item-row]').forEach((row) => {
      const n = Number(row.dataset.itemIndex);
      if (Number.isFinite(n) && n > max) max = n;
    });
    return max + 1;
  }

  function orderRowQtyPrice(row, fallback) {
    const qty = normalizeOrderQty(
      row.querySelector('[data-order-qty]')?.value ?? (fallback && fallback.qty)
    );
    const price = parsePrice(
      row.querySelector('[data-order-price]')?.value ?? (fallback && fallback.price)
    );
    return { qty, price };
  }

  function itemFromNewRow(row) {
    const { qty, price } = orderRowQtyPrice(row);
    const item = {
      id: row.dataset.productId || '',
      slug: row.dataset.slug || '',
      name: row.dataset.name || '',
      cat: row.dataset.cat || '',
      variant: row.dataset.variant || '',
      variantKod: row.dataset.variantKod || '',
      qty,
      price,
      lineTotal: Math.round(price * qty * 100) / 100,
    };
    item.kod = orderItemKod(item);
    return item;
  }

  function collectOrderItemsForSave(order) {
    const original = order.items || [];
    const items = original.map((item, index) => {
      const row = editorFields.querySelector(
        '[data-order-item-row][data-item-index="' + index + '"]:not([data-new])'
      );
      if (!row || row.dataset.removed === '1') {
        return { ...item, remove: true };
      }
      const { qty, price } = orderRowQtyPrice(row, item);
      return { ...item, qty, price };
    });
    editorFields.querySelectorAll('[data-order-item-row][data-new="1"]').forEach((row) => {
      if (row.dataset.removed === '1') return;
      items.push(itemFromNewRow(row));
    });
    return items;
  }

  function productSearchHaystack(product) {
    const name = decodeHtml(product.name || '').toLowerCase();
    const slug = String(product.slug || '').toLowerCase();
    const id = String(product.id || '').toLowerCase();
    const cat = decodeHtml(product.cat || '').toLowerCase();
    const sku = String(product.sku || '').toLowerCase();
    const kods = (product.attributes || [])
      .filter((attr) => attr && /kodi/i.test(String(attr.name || '')))
      .map((attr) => String(attr.value || '').toLowerCase())
      .join(' ');
    return name + ' ' + slug + ' ' + id + ' ' + cat + ' ' + sku + ' ' + kods;
  }

  function searchCatalogProducts(query) {
    const q = String(query || '').trim().toLowerCase();
    const products = productsData.products || [];
    if (!q) return products.slice(0, 8);
    const matches = [];
    products.forEach((product) => {
      if (productSearchHaystack(product).includes(q)) matches.push(product);
    });
    return matches.slice(0, 12);
  }

  function orderAddVariantOptions(product) {
    if (!product) return [];
    const state = parseAdminVariantState(product);
    return splitCsv(state.values).map((value) => ({
      value,
      kod: (state.kodMap && state.kodMap[value]) || '',
      price:
        state.prices && state.prices[value] != null
          ? Number(state.prices[value]) || 0
          : Number(product.price) || 0,
    }));
  }

  function hideOrderAddResults() {
    const box = editorFields.querySelector('[data-order-add-results]');
    if (box) {
      box.hidden = true;
      box.innerHTML = '';
    }
  }

  function renderOrderAddResults(query) {
    const box = editorFields.querySelector('[data-order-add-results]');
    if (!box) return;
    const matches = searchCatalogProducts(query);
    if (!String(query || '').trim() || !matches.length) {
      box.hidden = !String(query || '').trim();
      box.innerHTML = String(query || '').trim()
        ? '<div class="order-add-empty">Nuk u gjet asnjë produkt.</div>'
        : '';
      return;
    }
    box.hidden = false;
    box.innerHTML = matches
      .map((product) => {
        const name = decodeHtml(product.name || '');
        const kod = productKod(product);
        const price = Number(product.price) || 0;
        return (
          '<button type="button" class="order-add-result" data-order-add-pick="' +
          escapeHtml(String(product.id)) +
          '"><span>' +
          escapeHtml(name) +
          (kod ? ' <span class="order-item-kod">' + escapeHtml(kod) + '</span>' : '') +
          '</span><span class="muted-inline">€' +
          price.toFixed(2) +
          '</span></button>'
        );
      })
      .join('');
  }

  function resetOrderAddPicker() {
    orderAddPicked = null;
    const search = editorFields.querySelector('[data-order-add-search]');
    const variantWrap = editorFields.querySelector('[data-order-add-variant-wrap]');
    const variantSelect = editorFields.querySelector('[data-order-add-variant]');
    if (search) search.value = '';
    if (variantSelect) variantSelect.innerHTML = '';
    if (variantWrap) variantWrap.hidden = true;
    hideOrderAddResults();
  }

  function pickOrderAddProduct(productId) {
    const product = (productsData.products || []).find(
      (entry) => String(entry.id) === String(productId)
    );
    if (!product) return;
    orderAddPicked = product;
    const search = editorFields.querySelector('[data-order-add-search]');
    const variantWrap = editorFields.querySelector('[data-order-add-variant-wrap]');
    const variantSelect = editorFields.querySelector('[data-order-add-variant]');
    if (search) search.value = decodeHtml(product.name || '');
    hideOrderAddResults();
    const variants = orderAddVariantOptions(product);
    if (variantSelect && variantWrap) {
      if (variants.length) {
        variantWrap.hidden = false;
        variantSelect.innerHTML = variants
          .map((variant) => {
            return (
              '<option value="' +
              escapeHtml(variant.value) +
              '" data-kod="' +
              escapeHtml(variant.kod) +
              '" data-price="' +
              escapeHtml(String(variant.price)) +
              '">' +
              escapeHtml(variant.value) +
              (variant.kod ? ' (' + escapeHtml(variant.kod) + ')' : '') +
              ' — €' +
              Number(variant.price || 0).toFixed(2) +
              '</option>'
            );
          })
          .join('');
        variantSelect.focus();
      } else {
        variantWrap.hidden = true;
        variantSelect.innerHTML = '';
      }
    }
  }

  function addSelectedProductToOrder() {
    if (!orderAddPicked) {
      const search = editorFields.querySelector('[data-order-add-search]');
      const matches = searchCatalogProducts(search ? search.value : '');
      if (matches.length === 1) {
        pickOrderAddProduct(matches[0].id);
      } else {
        showToast('Zgjidhni një produkt nga lista, pastaj shtypni Shto.');
        if (search) renderOrderAddResults(search.value);
        return;
      }
    }
    const product = orderAddPicked;
    if (!product) return;
    const variants = orderAddVariantOptions(product);
    const variantSelect = editorFields.querySelector('[data-order-add-variant]');
    let variant = '';
    let variantKod = '';
    let price = Number(product.price) || 0;
    if (variants.length) {
      const selected = variantSelect && variantSelect.selectedOptions[0];
      variant = selected ? selected.value : variants[0].value;
      const match = variants.find((entry) => entry.value === variant) || variants[0];
      variantKod = match.kod || '';
      price = Number(match.price) || 0;
    }
    const displayName = variant
      ? decodeHtml(product.name || '') + ' — ' + variant
      : decodeHtml(product.name || '');
    const item = {
      id: String(product.id || ''),
      slug: product.slug || '',
      name: displayName,
      cat: decodeHtml(product.cat || ''),
      variant,
      variantKod,
      qty: 1,
      price,
    };
    if (!item.variantKod) item.variantKod = orderItemKod(item);
    const tbody = editorFields.querySelector('[data-order-items-body]');
    if (!tbody) return;
    const empty = tbody.querySelector('[data-order-empty-row]');
    if (empty) empty.remove();
    tbody.insertAdjacentHTML('beforeend', orderItemRowHtml(item, nextOrderRowIndex(), { isNew: true }));
    refreshOrderTotalsPreview();
    resetOrderAddPicker();
    const search = editorFields.querySelector('[data-order-add-search]');
    if (search) search.focus();
  }

  function bindOrderEditorDelegation() {
    if (editorFields.dataset.orderDelegation === '1') return;
    editorFields.dataset.orderDelegation = '1';

    editorFields.addEventListener('click', (e) => {
      const pickBtn = e.target.closest('[data-order-add-pick]');
      if (pickBtn) {
        pickOrderAddProduct(pickBtn.dataset.orderAddPick);
        return;
      }
      const addBtn = e.target.closest('[data-order-add-btn]');
      if (addBtn) {
        e.preventDefault();
        addSelectedProductToOrder();
        return;
      }
      const minus = e.target.closest('[data-order-qty-minus]');
      if (minus) {
        const row = minus.closest('[data-order-item-row]');
        const input = row && row.querySelector('[data-order-qty]');
        if (!input) return;
        input.value = String(normalizeOrderQty(Number(input.value) - 1));
        refreshOrderTotalsPreview();
        return;
      }
      const plus = e.target.closest('[data-order-qty-plus]');
      if (plus) {
        const row = plus.closest('[data-order-item-row]');
        const input = row && row.querySelector('[data-order-qty]');
        if (!input) return;
        input.value = String(normalizeOrderQty(Number(input.value) + 1));
        refreshOrderTotalsPreview();
        return;
      }
      const remove = e.target.closest('[data-order-remove]');
      if (remove) {
        const row = remove.closest('[data-order-item-row]');
        if (!row) return;
        row.hidden = true;
        row.dataset.removed = '1';
        refreshOrderTotalsPreview();
      }
    });

    editorFields.addEventListener('input', (e) => {
      if (e.target.matches('[data-order-qty], [data-order-price]')) {
        refreshOrderTotalsPreview();
      }
      if (e.target.matches('[data-order-add-search]')) {
        orderAddPicked = null;
        const variantWrap = editorFields.querySelector('[data-order-add-variant-wrap]');
        if (variantWrap) variantWrap.hidden = true;
        renderOrderAddResults(e.target.value);
      }
    });

    editorFields.addEventListener('change', (e) => {
      if (e.target.matches('[data-order-qty], [data-order-price]')) {
        refreshOrderTotalsPreview({ commit: true });
      }
    });

    editorFields.addEventListener(
      'blur',
      (e) => {
        if (e.target.matches('[data-order-qty], [data-order-price]')) {
          refreshOrderTotalsPreview({ commit: true });
        }
      },
      true
    );

    editorFields.addEventListener('keydown', (e) => {
      if (!e.target.matches('[data-order-add-search]')) return;
      if (e.key === 'Escape') {
        hideOrderAddResults();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const first = editorFields.querySelector('[data-order-add-pick]');
        if (!orderAddPicked && first) {
          pickOrderAddProduct(first.dataset.orderAddPick);
          return;
        }
        addSelectedProductToOrder();
      }
    });
  }

  function productKod(product) {
    if (!product) return '';
    const sku = String(product.sku || '').trim();
    if (sku) return sku;
    const attrs = product.attributes || [];
    const kodAttr = attrs.find((a) => a && /^kodi?$/i.test(String(a.name || '').trim()));
    if (!kodAttr || !kodAttr.value) return '';
    const kodList = splitCsvKeepEmpty(kodAttr.value).filter(Boolean);
    return kodList.length === 1 ? kodList[0] : '';
  }

  // Resolve the product code for an order line: use the stored variant code,
  // otherwise look it up in the catalog (variant Kodi, or the product SKU).
  function orderItemKod(item) {
    if (item.variantKod) return item.variantKod;
    const product = productsData.products.find(
      (p) => String(p.id) === String(item.id) || (item.slug && p.slug === item.slug)
    );
    if (!product) return '';
    const attrs = product.attributes || [];
    const kodAttr = attrs.find((a) => a && /^kodi?$/i.test(String(a.name || '').trim()));
    const kodList = kodAttr ? splitCsvKeepEmpty(kodAttr.value) : [];
    const variant = decodeHtml(item.variant || '').trim();
    if (variant && kodAttr) {
      const primary = attrs.find((a) => a && a !== kodAttr && a.value);
      if (primary) {
        const values = splitCsv(primary.value).map((v) => decodeHtml(v).trim());
        const idx = values.indexOf(variant);
        if (idx >= 0 && kodList[idx]) return kodList[idx];
      }
      return '';
    }
    if (kodList.filter(Boolean).length === 1) return kodList.filter(Boolean)[0];
    return productKod(product);
  }

  function printOrder(order) {
    const customer = order.customer || {};
    const createdAt = order.createdAt ? new Date(order.createdAt).toLocaleString('sq-AL') : '';
    const rows = (order.items || [])
      .map((item) => {
        const qty = normalizeOrderQty(item.qty);
        const price = Number(item.price) || 0;
        const lineTotal = Math.round(price * qty * 100) / 100;
        const kod = orderItemKod(item);
        return (
          '<tr><td>' +
          escapeHtml(item.name) +
          '</td><td class="kod">' +
          escapeHtml(kod || '—') +
          '</td><td class="num">' +
          qty +
          '</td><td class="num">€' +
          price.toFixed(2) +
          '</td><td class="num">€' +
          lineTotal.toFixed(2) +
          '</td></tr>'
        );
      })
      .join('');

    const html = `<!DOCTYPE html>
<html lang="sq">
<head>
<meta charset="utf-8">
<title>Porosia ${escapeHtml(order.id.slice(-8).toUpperCase())}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, "Segoe UI", Arial, sans-serif; color: #111827; margin: 2rem; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #f88837; padding-bottom: 1rem; margin-bottom: 1.5rem; }
  .brand { font-size: 1.6rem; font-weight: 800; letter-spacing: 0.02em; }
  .brand span { color: #f88837; }
  .meta { text-align: right; font-size: 0.9rem; color: #4b5563; }
  h1 { font-size: 1.15rem; margin: 0 0 0.25rem; }
  .client { margin-bottom: 1.5rem; font-size: 0.95rem; line-height: 1.55; }
  table { width: 100%; border-collapse: collapse; font-size: 0.92rem; }
  th { text-align: left; background: #f3f4f6; padding: 0.5rem 0.6rem; border-bottom: 2px solid #d1d5db; }
  td { padding: 0.45rem 0.6rem; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
  td.kod { font-family: ui-monospace, Menlo, monospace; white-space: nowrap; }
  th.num, td.num { text-align: right; white-space: nowrap; }
  .total-row { margin-top: 1rem; text-align: right; font-size: 1.1rem; font-weight: 700; }
  .footer { margin-top: 2.5rem; font-size: 0.8rem; color: #6b7280; border-top: 1px solid #e5e7eb; padding-top: 0.75rem; }
  @media print { body { margin: 0.5cm; } }
</style>
</head>
<body>
  <div class="head">
    <div>
      <img src="${location.origin}/images/eltex-logo-print.png" alt="Eltex Group" style="height:56px;width:auto;display:block;margin-bottom:0.4rem;">
      <div style="font-size:0.85rem;color:#6b7280;">eltexgroup-rks.com · info@eltexgroup-rks.com</div>
    </div>
    <div class="meta">
      <h1>Porosia ${escapeHtml(order.id.slice(-8).toUpperCase())}</h1>
      <div>Data: ${escapeHtml(createdAt)}</div>
      <div>Statusi: ${escapeHtml(orderStatusLabel(order.status))}</div>
      <div>Pagesa: ${escapeHtml(orderPaymentLabel(order.payment))}</div>
    </div>
  </div>
  <div class="client">
    <strong>Klienti:</strong> ${escapeHtml(customer.name || '')}<br>
    ${customer.company ? '<strong>Kompania:</strong> ' + escapeHtml(customer.company) + '<br>' : ''}
    <strong>Email:</strong> ${escapeHtml(customer.email || '')}<br>
    <strong>Telefoni:</strong> ${escapeHtml(customer.phone || '')}
    ${customer.notes ? '<br><strong>Shënime:</strong> ' + escapeHtml(customer.notes) : ''}
  </div>
  <table>
    <thead>
      <tr><th>Produkti</th><th>Kodi</th><th class="num">Sasia</th><th class="num">Çmimi</th><th class="num">Totali</th></tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="total-row">Totali: €${Number(order.total || 0).toFixed(2)}</div>
  <div class="footer">Eltex Group — Faleminderit për porosinë!</div>
  <script>window.addEventListener('load', function () { window.print(); });</script>
</body>
</html>`;

    const win = window.open('', '_blank');
    if (!win) {
      showToast('Lejoni dritaret pop-up për të printuar');
      return;
    }
    win.document.write(html);
    win.document.close();
    win.focus();
  }

  function csvCell(value) {
    const text = String(value == null ? '' : value);
    if (/[;"\n\r]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  function readOrderDraft(order) {
    const draft = {
      ...order,
      customer: {
        name: editorFields.querySelector('[name="customer_name"]')?.value.trim() || '',
        email: editorFields.querySelector('[name="customer_email"]')?.value.trim() || '',
        phone: editorFields.querySelector('[name="customer_phone"]')?.value.trim() || '',
        company: editorFields.querySelector('[name="customer_company"]')?.value.trim() || '',
        notes: editorFields.querySelector('[name="customer_notes"]')?.value.trim() || '',
      },
      status: editorFields.querySelector('[name="status"]')?.value || order.status,
      payment: editorFields.querySelector('[name="payment"]')?.value || order.payment || 'unpaid',
      items: (order.items || [])
        .map((item, index) => {
          const row = editorFields.querySelector(
            '[data-order-item-row][data-item-index="' + index + '"]:not([data-new])'
          );
          if (!row || row.dataset.removed === '1') return null;
          const { qty, price } = orderRowQtyPrice(row, item);
          return {
            ...item,
            qty,
            price,
            lineTotal: Math.round(price * qty * 100) / 100,
            kod: orderItemKod(item),
          };
        })
        .filter(Boolean)
        .concat(
          Array.from(editorFields.querySelectorAll('[data-order-item-row][data-new="1"]'))
            .filter((row) => row.dataset.removed !== '1')
            .map(itemFromNewRow)
        ),
    };
    draft.total = draft.items.reduce((sum, item) => sum + (Number(item.lineTotal) || 0), 0);
    return draft;
  }

  function downloadTextFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function xmlCell(value, type) {
    const text = String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
    return '<Cell><Data ss:Type="' + (type || 'String') + '">' + text + '</Data></Cell>';
  }

  function expertLine(item, orderItemKodFn) {
    const kod = item.kod || (orderItemKodFn ? orderItemKodFn(item) : '') || '';
    const qty = normalizeOrderQty(item.qty);
    const price = Number(item.price) || 0;
    const lineTotal = Number(item.lineTotal) || Math.round(price * qty * 100) / 100;
    return {
      artikulli: kod,
      emertimi: item.name || '',
      barkodi: kod,
      njesia: 'CP',
      sasia: qty,
      cmimi: price,
      vlera: lineTotal,
    };
  }

  async function exportOrderToExpert(order) {
    const customer = order.customer || {};
    const orderId = String(order.id || '').slice(-8).toUpperCase();
    const createdAt = order.createdAt
      ? new Date(order.createdAt).toLocaleString('sq-AL')
      : '';
    const buyer = customer.company || customer.name || '';
    const lines = (order.items || []).map((item) => expertLine(item, orderItemKod));

    const detailHeaders = [
      'Artikulli',
      'Emërtimi',
      'Artikulli tek furn.',
      'Barkodi',
      'Njësia matëse',
      'Stoqet',
      'Porositë e hapura',
      'Sasia',
      'Sasia në pako',
      'Sasia në copë',
      'Çmimi në valutë',
      'Çmimi pa Tvsh',
      'Vlera pa rabat',
      'Rabati %',
      'Rabati',
    ];

    const csvRows = lines.map((line) => [
      line.artikulli,
      line.emertimi,
      '',
      line.barkodi,
      line.njesia,
      '',
      '',
      line.sasia,
      '',
      '',
      line.cmimi.toFixed(2),
      line.cmimi.toFixed(2),
      line.vlera.toFixed(2),
      '0',
      '0',
    ]);

    const csv =
      '\uFEFF' +
      [
        ['Blerësi', buyer],
        ['Telefoni', customer.phone || ''],
        ['Email', customer.email || ''],
        ['Komenti', customer.notes || ''],
        ['Porosia web', orderId],
        ['Data', createdAt],
        ['Valuta', 'EUR'],
        ['Pagesa', orderPaymentLabel(order.payment)],
        [],
        detailHeaders,
        ...csvRows,
      ]
        .map((row) => row.map(csvCell).join(';'))
        .join('\r\n');

    const excelRows =
      '<Row>' +
      detailHeaders.map((h) => xmlCell(h)).join('') +
      '</Row>' +
      lines
        .map((line) => {
          return (
            '<Row>' +
            xmlCell(line.artikulli) +
            xmlCell(line.emertimi) +
            xmlCell('') +
            xmlCell(line.barkodi) +
            xmlCell(line.njesia) +
            xmlCell('') +
            xmlCell('') +
            xmlCell(line.sasia, 'Number') +
            xmlCell('') +
            xmlCell('') +
            xmlCell(line.cmimi.toFixed(2), 'Number') +
            xmlCell(line.cmimi.toFixed(2), 'Number') +
            xmlCell(line.vlera.toFixed(2), 'Number') +
            xmlCell('0', 'Number') +
            xmlCell('0', 'Number') +
            '</Row>'
          );
        })
        .join('');

    const excel =
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<?mso-application progid="Excel.Sheet"?>' +
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
      '<Worksheet ss:Name="Dokumenti"><Table>' +
      '<Row>' + xmlCell('Fusha') + xmlCell('Vlera') + '</Row>' +
      '<Row>' + xmlCell('Blerësi') + xmlCell(buyer) + '</Row>' +
      '<Row>' + xmlCell('Telefoni') + xmlCell(customer.phone || '') + '</Row>' +
      '<Row>' + xmlCell('Email') + xmlCell(customer.email || '') + '</Row>' +
      '<Row>' + xmlCell('Komenti') + xmlCell(customer.notes || '') + '</Row>' +
      '<Row>' + xmlCell('Porosia web') + xmlCell(orderId) + '</Row>' +
      '<Row>' + xmlCell('Data') + xmlCell(createdAt) + '</Row>' +
      '<Row>' + xmlCell('Valuta') + xmlCell('EUR') + '</Row>' +
      '<Row>' + xmlCell('Pagesa') + xmlCell(orderPaymentLabel(order.payment)) + '</Row>' +
      '</Table></Worksheet>' +
      '<Worksheet ss:Name="Detalet"><Table>' +
      excelRows +
      '</Table></Worksheet>' +
      '</Workbook>';

    downloadTextFile('Porosia-' + orderId + '-EXPERT.xls', excel, 'application/vnd.ms-excel');
    downloadTextFile('Porosia-' + orderId + '-EXPERT.csv', csv, 'text/csv;charset=utf-8');

    const pasteText = csvRows.map((row) => row.join('\t')).join('\n');
    try {
      await navigator.clipboard.writeText(pasteText);
      showToast(
        'U kopjua për EXPERT. Hape 030-Shitja Vendore, zgjidh Blerësin, kliko Artikulli, pastaj Ctrl+V.'
      );
    } catch (err) {
      showToast('Skedari EXPERT u shkarkua. Importoje Excel në 030-Shitja Vendore.');
    }
  }

  function openOrderViewer(orderId) {
    const order = ordersData.find((entry) => entry.id === orderId);
    if (!order) return;

    editorMode = 'order';
    editorIndex = ordersData.indexOf(order);
    editorTitle.textContent = 'Porosia ' + order.id.slice(-8).toUpperCase();
    deleteItemBtn.hidden = false;

    orderAddPicked = null;
    const itemsHtml = (order.items || [])
      .map((item, index) => orderItemRowHtml(item, index))
      .join('');

    const customer = order.customer || {};

    editorFields.innerHTML = `
      <div class="order-detail">
        <div class="field-grid order-customer-grid">
          <div>
            <label for="order-customer-name">Klienti</label>
            <input type="text" id="order-customer-name" name="customer_name" value="${escapeHtml(customer.name || '')}" required>
          </div>
          <div>
            <label for="order-customer-email">Email</label>
            <input type="email" id="order-customer-email" name="customer_email" value="${escapeHtml(customer.email || '')}">
          </div>
          <div>
            <label for="order-customer-phone">Telefoni</label>
            <input type="text" id="order-customer-phone" name="customer_phone" value="${escapeHtml(customer.phone || '')}">
          </div>
          <div>
            <label for="order-customer-company">Kompania</label>
            <input type="text" id="order-customer-company" name="customer_company" value="${escapeHtml(customer.company || '')}">
          </div>
          <div class="field-span-2">
            <label for="order-customer-notes">Shënime</label>
            <textarea id="order-customer-notes" name="customer_notes" rows="2">${escapeHtml(customer.notes || '')}</textarea>
          </div>
        </div>
        <table class="data-table compact">
          <thead><tr><th>Produkti</th><th>Sasia</th><th>Çmimi</th><th>Totali</th><th></th></tr></thead>
          <tbody data-order-items-body>${itemsHtml || '<tr data-order-empty-row><td colspan="5" class="muted-inline">Nuk ka produkte në këtë porosi.</td></tr>'}</tbody>
        </table>
        <div class="order-add-product">
          <div class="order-add-product-title">Shto produkt</div>
          <div class="order-add-product-row">
            <div class="order-add-search-wrap">
              <label for="order-add-search">Kërko produktin</label>
              <input type="search" id="order-add-search" data-order-add-search placeholder="Emri ose kodi..." autocomplete="off">
              <div class="order-add-results" data-order-add-results hidden></div>
            </div>
            <div class="order-add-variant-wrap" data-order-add-variant-wrap hidden>
              <label for="order-add-variant">Varianti</label>
              <select id="order-add-variant" data-order-add-variant></select>
            </div>
            <div class="order-add-btn-wrap">
              <label>&nbsp;</label>
              <button type="button" class="btn primary" data-order-add-btn>Shto</button>
            </div>
          </div>
        </div>
        <p><strong>Totali: <span data-order-total>€${Number(order.total || 0).toFixed(2)}</span></strong></p>
        <p class="field-hint">Ndryshoni klientin, sasinë, çmimin, shtoni ose hiqni produkte, pastaj shtypni Ruaj.</p>
        <div class="field-grid">
          <div>
            <label for="order-status">Statusi</label>
            <select name="status" id="order-status">
              <option value="new"${order.status === 'new' ? ' selected' : ''}>E re</option>
              <option value="processing"${order.status === 'processing' ? ' selected' : ''}>Në përpunim</option>
              <option value="done"${order.status === 'done' ? ' selected' : ''}>Përfunduar</option>
              <option value="cancelled"${order.status === 'cancelled' ? ' selected' : ''}>Anuluar</option>
            </select>
          </div>
          <div>
            <label for="order-payment">Pagesa</label>
            <select name="payment" id="order-payment">
              <option value="unpaid"${(order.payment || 'unpaid') === 'unpaid' ? ' selected' : ''}>E pa paguar</option>
              <option value="paid"${order.payment === 'paid' ? ' selected' : ''}>E paguar</option>
              <option value="balance"${order.payment === 'balance' ? ' selected' : ''}>Mbetje</option>
            </select>
          </div>
          <div class="order-print-wrap field-span-2">
            <label>&nbsp;</label>
            <div class="order-action-btns">
              <button type="button" class="btn ghost" data-print-order>Printo porosinë</button>
              <button type="button" class="btn primary" data-export-order>Dërgo te EXPERT</button>
            </div>
            <p class="field-hint">Hape EXPERT → 030-Shitja Vendore, zgjidh Blerësin, kliko kolonën Artikulli, pastaj Ctrl+V.</p>
          </div>
        </div>
      </div>`;
    bindOrderEditorDelegation();
    editorFields.querySelector('[data-print-order]')?.addEventListener('click', () => {
      printOrder(readOrderDraft(order));
    });
    editorFields.querySelector('[data-export-order]')?.addEventListener('click', () => {
      exportOrderToExpert(readOrderDraft(order));
    });
    editorDialog.showModal();
  }

  async function saveOrderEdits(orderId, status, items, customer, payment) {
    await api('/api/orders/' + encodeURIComponent(orderId), {
      method: 'PATCH',
      body: JSON.stringify({ status, items, customer, payment }),
    });
    showToast('Porosia u përditësua');
    ordersData = await api('/api/orders');
    renderOrders();
  }

  async function deleteOrder(orderId, forever) {
    if (forever) {
      await api('/api/orders/' + encodeURIComponent(orderId), { method: 'DELETE' });
      showToast('Porosia u fshi përgjithmonë');
    } else {
      await api('/api/orders/' + encodeURIComponent(orderId), {
        method: 'PATCH',
        body: JSON.stringify({ history: true }),
      });
      showToast('Porosia kaloi te Historia');
    }
    ordersData = await api('/api/orders');
    renderOrders();
  }

  function submissionTypeLabel(type) {
    const map = {
      contact: 'Kontakt',
      newsletter: 'Newsletter',
    };
    return map[type] || type;
  }

  function submissionStatusLabel(status) {
    const map = {
      new: 'E re',
      read: 'E lexuar',
      archived: 'Arkivuar',
    };
    return map[status] || status;
  }

  function renderSubmissions() {
    const q = submissionSearch.value.trim().toLowerCase();
    const type = submissionTypeFilter.value;
    const status = submissionStatusFilter.value;
    const rows = submissionsData.filter((entry) => {
      if (type && entry.type !== type) return false;
      if (status && entry.status !== status) return false;
      if (!q) return true;
      const hay = [entry.id, entry.name, entry.email, entry.phone, entry.message, entry.type]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    const newCount = submissionsData.filter((entry) => entry.status === 'new').length;
    setBadge('submissions-count', newCount || submissionsData.length);

    submissionsTable.innerHTML = rows.length
      ? rows
          .map((entry) => {
            return `
        <tr>
          <td>${escapeHtml(formatOrderDate(entry.createdAt))}</td>
          <td>${escapeHtml(submissionTypeLabel(entry.type))}</td>
          <td><strong>${escapeHtml(entry.name || '—')}</strong></td>
          <td><span class="muted-inline">${escapeHtml(entry.email)}</span></td>
          <td><span class="status-badge status-${escapeHtml(entry.status || 'new')}">${escapeHtml(submissionStatusLabel(entry.status))}</span></td>
          <td class="table-actions">
            <button type="button" class="btn ghost small" data-view-submission="${escapeHtml(entry.id)}">Shiko</button>
            <button type="button" class="btn danger small" data-delete-submission="${escapeHtml(entry.id)}">Fshi</button>
          </td>
        </tr>`;
          })
          .join('')
      : emptyRow(
          6,
          submissionsData.length ? 'Asnjë mesazh nuk përputhet me kërkimin.' : 'Ende nuk ka mesazhe.'
        );
  }

  function userStatusLabel(status) {
    const map = {
      pending: 'Në pritje',
      approved: 'Aprovuar',
      rejected: 'Refuzuar',
    };
    return map[status] || status;
  }

  function renderUsers() {
    const q = userSearch.value.trim().toLowerCase();
    const status = userStatusFilter.value;
    const rows = usersData.filter((user) => {
      if (status && user.status !== status) return false;
      if (!q) return true;
      const hay = [user.id, user.name, user.email, user.company, user.phone].join(' ').toLowerCase();
      return hay.includes(q);
    });

    const pendingCount = usersData.filter((user) => user.status === 'pending').length;
    setBadge('users-count', pendingCount || usersData.length);

    usersTable.innerHTML = rows.length
      ? rows
          .map((user) => {
            const actions =
              user.status === 'pending'
                ? `<button type="button" class="btn primary small" data-approve-user="${escapeHtml(user.id)}">Prano</button>
                   <button type="button" class="btn danger small" data-reject-user="${escapeHtml(user.id)}">Refuzo</button>`
                : user.status === 'approved'
                  ? `<button type="button" class="btn danger small" data-reject-user="${escapeHtml(user.id)}">Refuzo</button>`
                  : `<button type="button" class="btn primary small" data-approve-user="${escapeHtml(user.id)}">Prano</button>`;

            return `
        <tr>
          <td>${escapeHtml(formatOrderDate(user.createdAt))}</td>
          <td><strong>${escapeHtml(user.name)}</strong></td>
          <td><span class="muted-inline">${escapeHtml(user.email)}</span></td>
          <td>${escapeHtml(user.company || '—')}</td>
          <td><span class="status-badge status-${escapeHtml(user.status || 'pending')}">${escapeHtml(userStatusLabel(user.status))}</span></td>
          <td class="table-actions">${actions}
            <button type="button" class="btn ghost small" data-delete-user="${escapeHtml(user.id)}">Fshi</button>
          </td>
        </tr>`;
          })
          .join('')
      : emptyRow(6, usersData.length ? 'Asnjë përdorues nuk përputhet me filtrat.' : 'Ende nuk ka kërkesa për llogari.');
  }

  async function updateUserStatus(userId, status) {
    await api('/api/users/' + encodeURIComponent(userId), {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    usersData = await api('/api/users');
    renderUsers();
    showToast(status === 'approved' ? 'Llogaria u aprovua' : 'Llogaria u refuzua');
  }

  async function deleteUserAccount(userId) {
    await api('/api/users/' + encodeURIComponent(userId), { method: 'DELETE' });
    usersData = await api('/api/users');
    renderUsers();
    showToast('Përdoruesi u fshi');
  }

  function requestStatusLabel(status) {
    return status === 'done' ? 'Kryer' : 'Në pritje';
  }

  async function saveRequests() {
    await api('/api/requests', {
      method: 'PUT',
      body: JSON.stringify(requestsData),
    });
    requestsData = await api('/api/requests');
    renderRequests();
  }

  function renderRequests() {
    const status = requestStatusFilter.value;
    const rows = requestsData.filter((item) => !status || item.status === status);
    const pendingCount = requestsData.filter((item) => item.status !== 'done').length;
    setBadge('requests-count', pendingCount || requestsData.length);

    if (!rows.length) {
      requestsList.innerHTML =
        '<p class="requests-empty">' +
        (requestsData.length ? 'Asnjë kërkesë nuk përputhet me filtrin.' : 'Ende nuk ka kërkesa. Shtoni të parën më sipër.') +
        '</p>';
      return;
    }

    requestsList.innerHTML = rows
      .map((item, index) => {
        const number = requestsData.indexOf(item) + 1;
        const title = item.title ? `<h4 class="request-card-title">${escapeHtml(item.title)}</h4>` : '';
        const doneClass = item.status === 'done' ? ' is-done' : '';
        return `
        <article class="request-card${doneClass}" data-request-id="${escapeHtml(item.id)}">
          <div class="request-card-head">
            <span class="request-card-number">#${number}</span>
            <div class="request-card-meta">
              ${title}
              <p class="request-card-date">${escapeHtml(formatOrderDate(item.createdAt))} · ${escapeHtml(requestStatusLabel(item.status))}</p>
            </div>
            <span class="status-badge status-${item.status === 'done' ? 'approved' : 'pending'}">${escapeHtml(requestStatusLabel(item.status))}</span>
          </div>
          <p class="request-card-body">${escapeHtml(item.body)}</p>
          <div class="request-card-actions">
            <button type="button" class="btn ghost small" data-edit-request="${escapeHtml(item.id)}">Ndrysho</button>
            <button type="button" class="btn ghost small" data-toggle-request="${escapeHtml(item.id)}">${item.status === 'done' ? 'Rikthe në pritje' : 'Shëno kryer'}</button>
            <button type="button" class="btn danger small" data-delete-request="${escapeHtml(item.id)}">Fshi</button>
          </div>
        </article>`;
      })
      .join('');
  }

  function openRequestEditor(requestId) {
    const item = requestsData.find((entry) => entry.id === requestId);
    if (!item) return;

    editorMode = 'request';
    editorIndex = requestsData.indexOf(item);
    editorTitle.textContent = 'Ndrysho kërkesën #' + (editorIndex + 1);
    deleteItemBtn.hidden = false;
    editorFields.innerHTML = `
      <div class="field-grid">
        ${field('title', 'Titulli (opsional)', { full: true })}
        ${field('body', 'Përshkrimi *', { type: 'textarea', full: true, rows: 12 })}
      </div>`;
    fillEditorFields({
      title: item.title || '',
      body: item.body || '',
    });
    editorDialog.showModal();
  }

  function openSubmissionViewer(submissionId) {
    const entry = submissionsData.find((item) => item.id === submissionId);
    if (!entry) return;

    editorMode = 'submission';
    editorIndex = submissionsData.indexOf(entry);
    editorTitle.textContent = submissionTypeLabel(entry.type) + ' — ' + entry.id.slice(-8).toUpperCase();
    deleteItemBtn.hidden = false;

    editorFields.innerHTML = `
      <div class="order-detail">
        <p><strong>Lloji:</strong> ${escapeHtml(submissionTypeLabel(entry.type))}<br>
        <strong>Data:</strong> ${escapeHtml(formatOrderDate(entry.createdAt))}<br>
        <strong>Emri:</strong> ${escapeHtml(entry.name || '—')}<br>
        <strong>Email:</strong> ${escapeHtml(entry.email)}${
          entry.phone ? '<br><strong>Telefoni:</strong> ' + escapeHtml(entry.phone) : ''
        }</p>
        ${
          entry.message
            ? '<p><strong>Mesazhi:</strong><br>' + escapeHtml(entry.message).replace(/\n/g, '<br>') + '</p>'
            : ''
        }
        <div class="field-grid">
          <div>
            <label for="submission-status">Statusi</label>
            <select name="status" id="submission-status">
              <option value="new"${entry.status === 'new' ? ' selected' : ''}>E re</option>
              <option value="read"${entry.status === 'read' ? ' selected' : ''}>E lexuar</option>
              <option value="archived"${entry.status === 'archived' ? ' selected' : ''}>Arkivuar</option>
            </select>
          </div>
        </div>
      </div>`;
    editorDialog.showModal();
  }

  async function saveSubmissionStatus(submissionId, status) {
    await api('/api/submissions/' + encodeURIComponent(submissionId), {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    showToast('Statusi u përditësua');
    submissionsData = await api('/api/submissions');
    renderSubmissions();
  }

  async function deleteSubmission(submissionId) {
    await api('/api/submissions/' + encodeURIComponent(submissionId), { method: 'DELETE' });
    showToast('Mesazhi u fshi');
    submissionsData = await api('/api/submissions');
    renderSubmissions();
  }

  function truncateTagLabel(text, maxLen) {
    const label = decodeHtml(text || '');
    if (label.length <= maxLen) return label;
    return label.slice(0, maxLen - 1).trim() + '…';
  }

  function productCategorySlug(product) {
    return slugify(product.cat || 'Të Tjera');
  }

  function productMatchesSearch(product, query) {
    if (!query) return true;
    const hay = [
      product.name,
      product.cat,
      product.slug,
      product.sku,
      product.id,
      ...(product.categories || []),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(query);
  }

  function getProductCategoryOptions() {
    const map = new Map();

    productsData.products.forEach((product) => {
      const name = product.cat || 'Të Tjera';
      const slug = slugify(name);
      const entry = map.get(slug);
      if (entry) {
        entry.count += 1;
        return;
      }
      map.set(slug, { name, slug, count: 1 });
    });

    (productsData.categories || []).forEach((cat) => {
      if (!cat || !cat.name) return;
      const slug = cat.slug || slugify(cat.name);
      if (!map.has(slug)) {
        map.set(slug, { name: cat.name, slug, count: cat.count || 0 });
      }
    });

    const orderMap = new Map();
    (productsData.categories || []).forEach((cat) => {
      if (!cat || !cat.name || typeof cat.order !== 'number') return;
      orderMap.set(cat.slug || slugify(cat.name), cat.order);
      orderMap.set(slugify(cat.name), cat.order);
    });

    return Array.from(map.values()).sort((a, b) => {
      const aHas = orderMap.has(a.slug);
      const bHas = orderMap.has(b.slug);
      if (aHas && bHas && orderMap.get(a.slug) !== orderMap.get(b.slug)) {
        return orderMap.get(a.slug) - orderMap.get(b.slug);
      }
      if (aHas && !bHas) return -1;
      if (!aHas && bHas) return 1;
      return b.count - a.count || decodeHtml(a.name).localeCompare(decodeHtml(b.name), 'sq');
    });
  }

  function syncProductCategoryFilter() {
    const label = document.getElementById('cat-picker-label');
    const list = document.getElementById('cat-picker-list');
    const allBtn = productCategoryPicker && productCategoryPicker.querySelector('.cat-picker-all');
    if (!label || !list) return;

    const options = getProductCategoryOptions();
    const current = options.find((cat) => cat.slug === selectedProductCategorySlug);
    label.textContent = current ? decodeHtml(current.name) : 'Të gjitha kategoritë';
    if (allBtn) allBtn.classList.toggle('is-selected', !selectedProductCategorySlug);

    list.innerHTML = options
      .map((cat) => {
        const selected = cat.slug === selectedProductCategorySlug ? ' is-selected' : '';
        return `<li class="cat-picker-row${selected}" data-category-slug="${escapeHtml(cat.slug)}" draggable="true">
          <span class="cat-picker-handle" title="Tërhiqeni për ta rirenditur" aria-hidden="true">⋮⋮</span>
          <span class="cat-picker-option">
            <span class="cat-picker-name">${escapeHtml(decodeHtml(cat.name))}</span>
            <span class="cat-picker-count">${cat.count}</span>
          </span>
        </li>`;
      })
      .join('');
  }

  function updateProductFilterMeta(visibleCount) {
    if (!productFilterMeta) return;

    const q = productSearch.value.trim();
    const category = getProductCategoryOptions().find((cat) => cat.slug === selectedProductCategorySlug);
    const parts = [`${visibleCount} produkt${visibleCount === 1 ? '' : 'e'}`];

    if (category) parts.push(decodeHtml(category.name));
    if (q) parts.push(`kërkim: “${q}”`);

    if (!selectedProductCategorySlug && !q) {
      productFilterMeta.hidden = true;
      productFilterMeta.textContent = '';
      return;
    }

    if (selectedProductCategorySlug && !q) {
      parts.push('tërhiqni produktet për t’i renditur');
    }

    productFilterMeta.hidden = false;
    productFilterMeta.textContent = 'Duke shfaqur ' + parts.join(' · ');
  }

  function compareProductOrder(a, b) {
    const aHas = typeof a.order === 'number';
    const bHas = typeof b.order === 'number';
    if (aHas && bHas && a.order !== b.order) return a.order - b.order;
    if (aHas !== bHas) return aHas ? -1 : 1;
    const aPin = String(a.slug || '').toLowerCase() === 'kleme-katrore-metalike-per-lidhje-shiriti-tokezimi' || String(a.id) === '4719';
    const bPin = String(b.slug || '').toLowerCase() === 'kleme-katrore-metalike-per-lidhje-shiriti-tokezimi' || String(b.id) === '4719';
    if (aPin !== bPin) return aPin ? 1 : -1;
    return productsData.products.indexOf(a) - productsData.products.indexOf(b);
  }

  function renderProducts() {
    const q = productSearch.value.trim().toLowerCase();
    const searchMatcher = (product) => productMatchesSearch(product, q);

    syncProductCategoryFilter();

    const rows = productsData.products.filter((product) => {
      if (selectedProductCategorySlug && productCategorySlug(product) !== selectedProductCategorySlug) {
        return false;
      }
      return searchMatcher(product);
    });

    const reorderable = !!selectedProductCategorySlug && !q;
    if (selectedProductCategorySlug) rows.sort(compareProductOrder);

    updateProductFilterMeta(rows.length);
    setBadge('products-count', productsData.products.length);
    productsTable.innerHTML = rows.length
      ? rows
          .map((p) => {
            const idx = productsData.products.indexOf(p);
            const handle = reorderable
              ? '<td class="drag-col"><span class="product-drag-handle" title="Tërhiqeni për ta rirenditur">⋮⋮</span></td>'
              : '<td class="drag-col"></td>';
            return `
        <tr${reorderable ? ` draggable="true" data-product-id="${escapeHtml(p.id)}"` : ''}>
          ${handle}
          <td class="thumb-cell">${productThumb(p.image, p.name)}</td>
          <td><strong>${escapeHtml(p.name)}</strong></td>
          <td><span class="table-tag" title="${escapeHtml(decodeHtml(p.cat || ''))}">${escapeHtml(truncateTagLabel(p.cat || '', 42))}</span></td>
          <td>€${Number(p.price || 0).toFixed(2)}</td>
          <td class="table-actions">
            <button type="button" class="btn ghost small" data-edit-product="${idx}">Ndrysho</button>
            <button type="button" class="btn danger small" data-delete-product="${escapeHtml(p.id)}">Fshi</button>
          </td>
        </tr>`;
          })
          .join('')
      : emptyRow(6, productsData.products.length ? 'Asnjë produkt nuk përputhet me filtrat.' : 'Nuk ka produkte.');
  }

  async function saveProductOrder(orderedIds) {
    const slug = selectedProductCategorySlug;
    if (!slug) return;
    await patchProducts({
      action: 'reorder',
      categorySlug: slug,
      orderedIds,
    });
  }

  function renderPosts() {
    const q = postSearch.value.trim().toLowerCase();
    const rows = postsData.filter((p) => {
      if (!q) return true;
      return (
        (p.title || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.slug || '').toLowerCase().includes(q)
      );
    });

    setBadge('posts-count', postsData.length);
    postsTable.innerHTML = rows.length
      ? rows
          .map((p) => {
            const idx = postsData.indexOf(p);
            return `
        <tr>
          <td class="thumb-cell">${productThumb(p.image, p.title)}</td>
          <td><strong>${escapeHtml(p.title)}</strong></td>
          <td>${escapeHtml(p.category || '')}</td>
          <td>${escapeHtml(p.date || '')}</td>
          <td><button type="button" class="btn ghost small" data-edit-post="${idx}">Ndrysho</button></td>
        </tr>`;
          })
          .join('')
      : emptyRow(5, postsData.length ? 'Asnjë artikull nuk përputhet me kërkimin.' : 'Nuk ka artikuj.');
  }

  async function loadAll() {
    const [products, posts, orders, submissions, users, requests] = await Promise.all([
      api('/api/products'),
      api('/api/posts'),
      api('/api/orders'),
      api('/api/submissions'),
      api('/api/users'),
      api('/api/requests'),
    ]);
    productsData = products;
    postsData = posts;
    ordersData = orders;
    submissionsData = submissions;
    usersData = users;
    requestsData = requests;
    renderProducts();
    renderPosts();
    renderOrders();
    renderSubmissions();
    renderUsers();
    renderRequests();
  }

  function findProductIndex(id) {
    return productsData.products.findIndex((product) => String(product.id) === String(id));
  }

  function newProductId() {
    const bytes = new Uint8Array(4);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(bytes);
    else bytes.forEach((_, i) => { bytes[i] = Math.floor(Math.random() * 256); });
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return 'p_' + Date.now().toString(36) + hex;
  }

  function applyCatalog(catalog) {
    if (!catalog || !Array.isArray(catalog.products)) return;
    productsData = {
      products: catalog.products,
      categories: Array.isArray(catalog.categories) ? catalog.categories : productsData.categories || [],
      updatedAt: catalog.updatedAt || productsData.updatedAt,
    };
    renderProducts();
  }

  function toastSaved(updatedAt) {
    const when = updatedAt ? new Date(updatedAt).toLocaleString('sq-AL') : '';
    showToast(
      when
        ? `Produktet u ruajtën · faqja përditësohet menjëherë (${when})`
        : 'Produktet u ruajtën · faqja përditësohet menjëherë'
    );
  }

  async function patchProducts(patch) {
    const res = await api('/api/products', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    applyCatalog(res);
    return res;
  }

  async function saveProducts() {
    const res = await api('/api/products', {
      method: 'PUT',
      body: JSON.stringify(productsData),
    });
    if (Array.isArray(res.products)) applyCatalog(res);
    else {
      productsData = await api('/api/products');
      renderProducts();
    }
    toastSaved(res.updatedAt);
    return res;
  }

  async function deleteProduct(id) {
    const index = findProductIndex(id);
    if (index === -1) throw new Error('Produkti nuk u gjet');
    const res = await patchProducts({ action: 'delete', id: String(id) });
    toastSaved(res.updatedAt);
  }

  async function savePosts() {
    await api('/api/posts', {
      method: 'PUT',
      body: JSON.stringify(postsData),
    });
    postsData = await api('/api/posts');
    showToast('Artikujt u ruajtën');
    renderPosts();
  }

  function field(name, label, opts = {}) {
    const type = opts.type || 'text';
    const cls = opts.full ? 'full' : '';
    if (type === 'textarea') {
      return `<div class="${cls}"><label>${escapeHtml(label)}</label><textarea name="${name}" rows="${opts.rows || 5}"></textarea></div>`;
    }
    const extra = [
      opts.step ? `step="${opts.step}"` : '',
      opts.placeholder ? `placeholder="${escapeHtml(opts.placeholder)}"` : '',
    ]
      .filter(Boolean)
      .join(' ');
    return `<div class="${cls}"><label>${escapeHtml(label)}</label><input type="${type}" name="${name}" ${extra}></div>`;
  }

  function fillEditorFields(values) {
    editorFields.querySelectorAll('[name]').forEach((el) => {
      if (Object.prototype.hasOwnProperty.call(values, el.name)) {
        let value = values[el.name] == null ? '' : String(values[el.name]);
        if (el.name === 'cat') value = decodeHtml(value);
        el.value = value;
      }
    });
  }

  function openProductEditor(index) {
    editorMode = 'product';
    editorIndex = index;
    const isNew = index < 0;
    const p = isNew
      ? {
          id: '',
          slug: '',
          name: '',
          cat: '',
          price: 0,
          sku: '',
          image: '',
          short_description: '',
          description: '',
          categories: [],
          attributes: [],
          variant_attribute: '',
          variant_prices: {},
          variant_images: {},
        }
      : { ...productsData.products[index] };

    editorProductId = isNew ? null : String(p.id);
    const variantState = parseAdminVariantState(p);

    editorTitle.textContent = isNew ? 'Produkt i Ri' : 'Ndrysho Produktin';
    deleteItemBtn.hidden = isNew;
    editorFields.innerHTML = `
      <div class="field-grid">
        ${field('name', 'Emri i produktit *', { full: true })}
        ${field('price', 'Çmimi bazë (EUR)', { type: 'number', step: '0.01' })}
        ${field('sku', 'Kodi', { placeholder: 'p.sh. LC1-D25' })}
        ${categoryField('cat', 'Kategoria *', p.cat || '')}
        ${imageUploadField(p.image || '')}
        <div class="full product-variant-section">
          <h3 class="product-variant-section-title">Variantet, kodet &amp; çmimet</h3>
          <p class="field-hint">Për produkte pa variante, shkruani kodin te fusha Kodi më sipër. Për produkte me opsione (p.sh. madhësi, model), shkruani emrin e atributit dhe vlerat e ndara me presje. Pastaj plotësoni kodin, çmimin dhe foton për çdo variant.</p>
          ${field('variant_attribute', 'Emri i atributit (p.sh. Modeli/Tipi)', { full: true })}
          ${field('variant_values', 'Vlerat e variantit (të ndara me presje)', { full: true })}
          ${variantPriceFieldsHtml(variantState, p.price ?? 0)}
        </div>
        ${richField('short_description', 'Përshkrim i shkurtër')}
        ${richField('description', 'Përshkrim i plotë', { tall: true })}
      </div>`;
    fillEditorFields({
      name: p.name || '',
      price: p.price ?? 0,
      sku: p.sku || '',
      cat: p.cat || '',
      variant_attribute: variantState.attributeName || '',
      variant_values: variantState.values || '',
    });
    const attrInput = editorFields.querySelector('[name="variant_attribute"]');
    const valuesInput = editorFields.querySelector('[name="variant_values"]');
    if (attrInput) attrInput.value = variantState.attributeName || '';
    if (valuesInput) valuesInput.value = variantState.values || '';
    initRichEditors(editorFields, {
      short_description: richContentForEditor(p, 'short_description'),
      description: richContentForEditor(p, 'description'),
    });
    bindImageUpload(editorFields);
    bindVariantPriceEditor(editorFields);
    editorDialog.showModal();
  }

  function openPostEditor(index) {
    editorMode = 'post';
    editorIndex = index;
    editorProductId = null;
    const isNew = index < 0;
    const p = isNew
      ? { id: Date.now(), slug: '', title: '', category: 'B2B Artikuj', date: new Date().toISOString().slice(0, 10), image: '', excerpt: '', content: '' }
      : { ...postsData[index] };

    editorTitle.textContent = isNew ? 'Artikull i Ri' : 'Ndrysho Artikullin';
    deleteItemBtn.hidden = isNew;
    editorFields.innerHTML = `
      <div class="field-grid">
        ${field('title', 'Titulli *', { full: true })}
        ${field('category', 'Kategoria')}
        ${field('date', 'Data', { type: 'date' })}
        ${imageUploadField(p.image || '', 'Imazhi i artikullit')}
        ${richField('excerpt', 'Përmbledhje')}
        ${richField('content', 'Përmbajtja', { tall: true })}
      </div>`;
    fillEditorFields({
      title: p.title || '',
      category: p.category || '',
      date: p.date || '',
    });
    initRichEditors(editorFields, {
      excerpt: p.excerpt || '',
      content: p.content || '',
    });
    bindImageUpload(editorFields);
    editorDialog.showModal();
  }

  function readForm() {
    const data = {};
    editorFields.querySelectorAll('[name]').forEach((el) => {
      if (richEditors[el.name]) return;
      data[el.name] = el.type === 'number' ? Number(el.value) : el.value.trim();
    });
    Object.keys(richEditors).forEach((name) => {
      const html = richEditors[name].root.innerHTML;
      data[name] = isEmptyRichHtml(html) ? '' : html.trim();
    });
    return data;
  }

  const editorError = document.getElementById('editor-error');

  // Toasts render below the modal dialog's top layer, so errors raised while
  // the editor is open must be shown inside the dialog to be visible.
  function showEditorError(message) {
    const text = message || 'Ndodhi një gabim. Provoni përsëri.';
    if (editorDialog.open && editorError) {
      editorError.textContent = text;
      editorError.hidden = false;
    } else {
      showToast(text);
    }
  }

  function clearEditorError() {
    if (editorError) {
      editorError.hidden = true;
      editorError.textContent = '';
    }
  }

  editorDialog.addEventListener('close', clearEditorError);

  editorForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearEditorError();
    const data = readForm();

    try {
      setBusy(editorSubmitBtn, true, 'Duke ruajtur...');

      if (editorMode === 'order') {
        const order = ordersData[editorIndex];
        const status = editorFields.querySelector('[name="status"]').value;
        const payment = editorFields.querySelector('[name="payment"]')?.value || 'unpaid';
        const customer = {
          name: editorFields.querySelector('[name="customer_name"]')?.value.trim() || '',
          email: editorFields.querySelector('[name="customer_email"]')?.value.trim() || '',
          phone: editorFields.querySelector('[name="customer_phone"]')?.value.trim() || '',
          company: editorFields.querySelector('[name="customer_company"]')?.value.trim() || '',
          notes: editorFields.querySelector('[name="customer_notes"]')?.value.trim() || '',
        };
        if (!customer.name) throw new Error('Emri i klientit është i detyrueshëm');
        const items = collectOrderItemsForSave(order);
        if (!items.some((item) => !item.remove)) {
          throw new Error('Porosia duhet të ketë të paktën një produkt');
        }
        await saveOrderEdits(order.id, status, items, customer, payment);
        editorDialog.close();
        return;
      }

      if (editorMode === 'submission') {
        const submission = submissionsData[editorIndex];
        const status = editorFields.querySelector('[name="status"]').value;
        await saveSubmissionStatus(submission.id, status);
        editorDialog.close();
        return;
      }

      if (editorMode === 'product') {
        if (!data.name) throw new Error('Emri i produktit është i detyrueshëm');
        if (!data.cat) throw new Error('Kategoria është e detyrueshme');
        const existing = editorProductId
          ? productsData.products.find((product) => String(product.id) === String(editorProductId))
          : editorIndex >= 0
            ? productsData.products[editorIndex]
            : null;
        if (existing) {
          data.slug = existing.slug || slugify(data.name);
          data.id = existing.id;
        } else {
          data.slug = slugify(data.name);
          data.id = newProductId();
        }
        data.currency = 'EUR';
        data.price = Number(data.price) || 0;
        data.sku = String(data.sku || '').trim();
        data.categories = data.cat ? [data.cat] : [];
        data.permalink = '/produkt/' + data.slug;
        data.image = editorFields.querySelector('[name="image"]')?.value.trim() || '';
        data.variant_attribute = String(data.variant_attribute || '').trim();
        data.attributes = buildAttributesFromEditor(existing || {}, data);
        data.variant_prices = readVariantPricesFromEditor();
        data.variant_images = readVariantImagesFromEditor();
        delete data.variant_values;
        delete data.variant_kods;

        ['short_description', 'description'].forEach((field) => {
          const html = data[field] || '';
          if (html) {
            data[field + '_html'] = html;
            data[field] = htmlToPlainText(html);
          } else {
            data[field + '_html'] = '';
            data[field] = '';
          }
        });

        const payload = { ...(existing || {}), ...data };
        const res = await patchProducts({ action: 'upsert', product: payload });
        toastSaved(res.updatedAt);
      } else if (editorMode === 'post') {
        if (!data.title) throw new Error('Titulli është i detyrueshëm');
        if (editorIndex < 0) {
          data.slug = slugify(data.title);
          data.id = Date.now();
        } else {
          const existing = postsData[editorIndex];
          data.slug = existing.slug || slugify(data.title);
          data.id = existing.id;
        }
        data.image = editorFields.querySelector('[name="image"]')?.value.trim() || '';

        if (editorIndex < 0) postsData.unshift(data);
        else postsData[editorIndex] = { ...postsData[editorIndex], ...data };

        await savePosts();
      } else if (editorMode === 'request') {
        if (!data.body) throw new Error('Përshkrimi i kërkesës është i detyrueshëm');
        const existing = requestsData[editorIndex];
        requestsData[editorIndex] = {
          ...existing,
          title: data.title || '',
          body: data.body,
          updatedAt: new Date().toISOString(),
        };
        await saveRequests();
        showToast('Kërkesa u ruajt');
      }

      editorDialog.close();
      resetRichEditors();
    } catch (err) {
      showEditorError(err.message);
    } finally {
      setBusy(editorSubmitBtn, false, 'Ruaj');
    }
  });

  deleteItemBtn.addEventListener('click', async () => {
    const editingOrder = editorMode === 'order' && editorIndex >= 0 ? ordersData[editorIndex] : null;
    const orderGoneForever = !!(editingOrder && editingOrder.history);
    const confirmMessage =
      editorMode === 'order'
        ? orderGoneForever
          ? 'Kjo porosi fshihet përgjithmonë dhe nuk kthehet.'
          : 'Porosia kalon te Historia. Nuk fshihet përgjithmonë.'
        : editorMode === 'submission'
          ? 'Je i sigurt që do ta fshish këtë mesazh?'
          : 'Je i sigurt që do ta fshish?';
    if (!confirm(confirmMessage)) return;
    try {
      if (editorMode === 'order' && editorIndex >= 0) {
        await deleteOrder(ordersData[editorIndex].id, !!(ordersData[editorIndex] && ordersData[editorIndex].history));
      } else if (editorMode === 'submission' && editorIndex >= 0) {
        await deleteSubmission(submissionsData[editorIndex].id);
      } else if (editorMode === 'product' && (editorProductId || editorIndex >= 0)) {
        const existing =
          (editorProductId &&
            productsData.products.find((product) => String(product.id) === String(editorProductId))) ||
          productsData.products[editorIndex];
        if (existing) await deleteProduct(existing.id);
      } else if (editorMode === 'post' && editorIndex >= 0) {
        postsData.splice(editorIndex, 1);
        await savePosts();
      } else if (editorMode === 'request' && editorIndex >= 0) {
        requestsData.splice(editorIndex, 1);
        await saveRequests();
        showToast('Kërkesa u fshi');
      }
      editorDialog.close();
      resetRichEditors();
    } catch (err) {
      showEditorError(err.message);
    }
  });

  document.getElementById('close-dialog').addEventListener('click', () => {
    resetRichEditors();
    editorDialog.close();
  });
  document.getElementById('cancel-dialog').addEventListener('click', () => {
    resetRichEditors();
    editorDialog.close();
  });

  ordersTable.addEventListener('click', (e) => {
    const viewBtn = e.target.closest('[data-view-order]');
    if (viewBtn) {
      openOrderViewer(viewBtn.dataset.viewOrder);
      return;
    }

    const deleteBtn = e.target.closest('[data-delete-order]');
    if (deleteBtn) {
      const order = ordersData.find((entry) => entry.id === deleteBtn.dataset.deleteOrder);
      const forever = !!(order && order.history);
      const message = forever
        ? 'Kjo porosi fshihet përgjithmonë dhe nuk kthehet.'
        : 'Porosia kalon te Historia. Nuk fshihet përgjithmonë.';
      if (!confirm(message)) return;
      deleteOrder(deleteBtn.dataset.deleteOrder, forever).catch((err) => showToast(err.message));
    }
  });

  if (ordersHistoryBtn) {
    ordersHistoryBtn.addEventListener('click', () => {
      ordersHistoryView = !ordersHistoryView;
      renderOrders();
    });
  }

  orderSearch.addEventListener('input', renderOrders);
  orderStatusFilter.addEventListener('change', renderOrders);
  orderPaymentFilter.addEventListener('change', renderOrders);

  submissionsTable.addEventListener('click', (e) => {
    const viewBtn = e.target.closest('[data-view-submission]');
    if (viewBtn) {
      openSubmissionViewer(viewBtn.dataset.viewSubmission);
      return;
    }

    const deleteBtn = e.target.closest('[data-delete-submission]');
    if (deleteBtn) {
      if (!confirm('Je i sigurt që do ta fshish këtë mesazh?')) return;
      deleteSubmission(deleteBtn.dataset.deleteSubmission).catch((err) => showToast(err.message));
    }
  });

  submissionSearch.addEventListener('input', renderSubmissions);
  submissionTypeFilter.addEventListener('change', renderSubmissions);
  submissionStatusFilter.addEventListener('change', renderSubmissions);

  usersTable.addEventListener('click', (e) => {
    const approveBtn = e.target.closest('[data-approve-user]');
    if (approveBtn) {
      updateUserStatus(approveBtn.dataset.approveUser, 'approved').catch((err) => showToast(err.message));
      return;
    }

    const rejectBtn = e.target.closest('[data-reject-user]');
    if (rejectBtn) {
      if (!confirm('Je i sigurt që do ta refuzosh këtë llogari?')) return;
      updateUserStatus(rejectBtn.dataset.rejectUser, 'rejected').catch((err) => showToast(err.message));
      return;
    }

    const deleteBtn = e.target.closest('[data-delete-user]');
    if (deleteBtn) {
      if (!confirm('Je i sigurt që do ta fshish këtë përdorues?')) return;
      deleteUserAccount(deleteBtn.dataset.deleteUser).catch((err) => showToast(err.message));
    }
  });

  userSearch.addEventListener('input', renderUsers);
  userStatusFilter.addEventListener('change', renderUsers);

  addRequestBtn.addEventListener('click', async () => {
    const title = requestTitleInput.value.trim();
    const body = requestBodyInput.value.trim();
    if (!body) {
      showToast('Shkruani përshkrimin e kërkesës');
      return;
    }
    try {
      setBusy(addRequestBtn, true, 'Duke ruajtur...');
      const now = new Date().toISOString();
      requestsData.unshift({
        id: 'req_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
        title,
        body,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      });
      await saveRequests();
      requestTitleInput.value = '';
      requestBodyInput.value = '';
      showToast('Kërkesa u shtua');
    } catch (err) {
      showToast(err.message);
    } finally {
      setBusy(addRequestBtn, false, '+ Shto kërkesën');
    }
  });

  requestStatusFilter.addEventListener('change', renderRequests);

  requestsList.addEventListener('click', (e) => {
    const editBtn = e.target.closest('[data-edit-request]');
    if (editBtn) {
      openRequestEditor(editBtn.dataset.editRequest);
      return;
    }

    const toggleBtn = e.target.closest('[data-toggle-request]');
    if (toggleBtn) {
      const item = requestsData.find((entry) => entry.id === toggleBtn.dataset.toggleRequest);
      if (!item) return;
      item.status = item.status === 'done' ? 'pending' : 'done';
      item.updatedAt = new Date().toISOString();
      saveRequests()
        .then(() => showToast(item.status === 'done' ? 'Kërkesa u shënua kryer' : 'Kërkesa u rikthye në pritje'))
        .catch((err) => showToast(err.message));
      return;
    }

    const deleteBtn = e.target.closest('[data-delete-request]');
    if (deleteBtn) {
      if (!confirm('Je i sigurt që do ta fshish këtë kërkesë?')) return;
      const index = requestsData.findIndex((entry) => entry.id === deleteBtn.dataset.deleteRequest);
      if (index === -1) return;
      requestsData.splice(index, 1);
      saveRequests()
        .then(() => showToast('Kërkesa u fshi'))
        .catch((err) => showToast(err.message));
    }
  });

  productsTable.addEventListener('click', (e) => {
    const editBtn = e.target.closest('[data-edit-product]');
    if (editBtn) {
      openProductEditor(Number(editBtn.dataset.editProduct));
      return;
    }

    const deleteBtn = e.target.closest('[data-delete-product]');
    if (deleteBtn) {
      if (!confirm('Je i sigurt që do ta fshish këtë produkt?')) return;
      deleteProduct(deleteBtn.dataset.deleteProduct).catch((err) => showToast(err.message));
    }
  });

  let productDragId = null;
  let productDrop = null;

  function clearProductDropMarkers() {
    productsTable.querySelectorAll('.drop-before, .drop-after').forEach((el) => {
      el.classList.remove('drop-before', 'drop-after');
    });
  }

  productsTable.addEventListener('dragstart', (e) => {
    const row = e.target.closest('tr[data-product-id]');
    if (!row || e.target.closest('button, a')) {
      e.preventDefault();
      return;
    }
    productDragId = row.dataset.productId;
    row.classList.add('is-dragging');
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', productDragId); } catch (_) {}
  });

  productsTable.addEventListener('dragover', (e) => {
    if (!productDragId) return;
    e.preventDefault();
    const row = e.target.closest('tr[data-product-id]');
    clearProductDropMarkers();
    if (!row || row.dataset.productId === productDragId) {
      productDrop = null;
      return;
    }
    const rect = row.getBoundingClientRect();
    const after = e.clientY > rect.top + rect.height / 2;
    row.classList.add(after ? 'drop-after' : 'drop-before');
    productDrop = { id: row.dataset.productId, after };
    const scroller = productsTable.closest('.table-wrap');
    if (scroller) {
      const bounds = scroller.getBoundingClientRect();
      if (e.clientY < bounds.top + 48) scroller.scrollTop -= 14;
      else if (e.clientY > bounds.bottom - 48) scroller.scrollTop += 14;
    }
  });

  productsTable.addEventListener('drop', async (e) => {
    if (!productDragId) return;
    e.preventDefault();
    const target = productDrop;
    const movedId = productDragId;
    clearProductDropMarkers();
    if (!target) return;

    const ids = [...productsTable.querySelectorAll('tr[data-product-id]')].map((row) => row.dataset.productId);
    const from = ids.indexOf(movedId);
    if (from === -1) return;
    ids.splice(from, 1);
    let to = ids.indexOf(target.id);
    if (to === -1) return;
    if (target.after) to += 1;
    ids.splice(to, 0, movedId);

    try {
      await saveProductOrder(ids);
      showToast('Renditja e produkteve u ruajt');
    } catch (err) {
      showToast(err.message || 'Gabim gjatë ruajtjes së renditjes');
      renderProducts();
    }
  });

  productsTable.addEventListener('dragend', () => {
    productDragId = null;
    productDrop = null;
    clearProductDropMarkers();
    productsTable.querySelectorAll('.is-dragging').forEach((el) => el.classList.remove('is-dragging'));
  });

  postsTable.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-edit-post]');
    if (btn) openPostEditor(Number(btn.dataset.editPost));
  });

  document.getElementById('add-product-btn').addEventListener('click', () => openProductEditor(-1));
  const categoriesDialog = document.getElementById('categories-dialog');
  const categoriesList = document.getElementById('categories-list');
  const newCategoryInput = document.getElementById('new-category-name');

  function renderCategoriesList() {
    const options = getProductCategoryOptions();
    categoriesList.innerHTML = options.length
      ? options
          .map((cat) => {
            const name = decodeHtml(cat.name);
            const countLabel = `${cat.count} produkt${cat.count === 1 ? '' : 'e'}`;
            const deleteBtn =
              cat.count > 0
                ? `<button type="button" class="btn ghost small" disabled title="Zhvendosni produktet në një kategori tjetër fillimisht">Fshi</button>`
                : `<button type="button" class="btn danger small" data-delete-category="${escapeHtml(cat.slug)}">Fshi</button>`;
            return `<li data-category-slug="${escapeHtml(cat.slug)}" draggable="true">
              <span class="cat-handle" title="Tërhiqeni për ta rirenditur" aria-hidden="true">⋮⋮</span>
              <div class="cat-info">
                <span class="cat-name">${escapeHtml(name)}</span>
                <span class="cat-count">${countLabel}</span>
              </div>
              <div class="cat-actions">
                <button type="button" class="btn ghost small" data-edit-category="${escapeHtml(cat.slug)}">Ndrysho</button>
                ${deleteBtn}
              </div>
            </li>`;
          })
          .join('')
      : '<li class="cat-empty">Nuk ka kategori.</li>';
  }

  function beginCategoryEdit(slug) {
    const cat = getProductCategoryOptions().find((c) => c.slug === slug);
    const row = categoriesList.querySelector(`[data-category-slug="${slug}"]`);
    if (!cat || !row) return;

    // Cancel any other open edit rows first.
    renderCategoriesList();
    const freshRow = categoriesList.querySelector(`[data-category-slug="${slug}"]`);
    if (!freshRow) return;

    const currentName = decodeHtml(cat.name);
    freshRow.classList.add('is-editing');
    freshRow.removeAttribute('draggable');
    freshRow.innerHTML = `
      <div class="cat-edit-row">
        <input type="text" class="cat-edit-input" value="${escapeHtml(currentName)}" aria-label="Emri i ri i kategorisë">
        <div class="cat-actions">
          <button type="button" class="btn primary small" data-save-category="${escapeHtml(slug)}">Ruaj</button>
          <button type="button" class="btn ghost small" data-cancel-category-edit>Anulo</button>
        </div>
      </div>`;
    const input = freshRow.querySelector('.cat-edit-input');
    input.focus();
    input.select();
  }

  async function saveCategoryOrder(orderedSlugs) {
    if (!Array.isArray(productsData.categories)) productsData.categories = [];
    const options = getProductCategoryOptions();
    orderedSlugs.forEach((slug, index) => {
      const existing = productsData.categories.find(
        (c) => c && c.name && (c.slug || slugify(c.name)) === slug
      );
      if (existing) {
        existing.order = index;
        return;
      }
      const opt = options.find((o) => o.slug === slug);
      if (opt) {
        productsData.categories.push({
          name: opt.name,
          slug: opt.slug,
          count: opt.count,
          order: index,
        });
      }
    });
    await patchProducts({
      action: 'reorder-categories',
      orderedSlugs,
    });
  }

  async function renameCategory(oldSlug, newName) {
    const name = (newName || '').trim();
    if (!name) {
      showToast('Emri i kategorisë është i detyrueshëm');
      return;
    }

    const oldCat = getProductCategoryOptions().find((c) => c.slug === oldSlug);
    if (!oldCat) return;

    const newSlug = slugify(name);
    if (!newSlug) {
      showToast('Emri i kategorisë është i pavlefshëm');
      return;
    }

    if (
      newSlug !== oldSlug &&
      getProductCategoryOptions().some((cat) => cat.slug === newSlug)
    ) {
      showToast('Kjo kategori ekziston tashmë');
      return;
    }

    if (decodeHtml(oldCat.name) === name && newSlug === oldSlug) {
      renderCategoriesList();
      return;
    }

    if (selectedProductCategorySlug === oldSlug) {
      selectedProductCategorySlug = newSlug;
    }

    try {
      await patchProducts({ action: 'rename-category', oldSlug, name });
      renderCategoriesList();
      renderProducts();
      showToast(`Kategoria u riemërua në “${name}”`);
    } catch (err) {
      showToast(err.message || 'Gabim gjatë ndryshimit të kategorisë');
    }
  }

  async function addCategory() {
    const name = (newCategoryInput.value || '').trim();
    if (!name) return;
    const slug = slugify(name);
    if (getProductCategoryOptions().some((cat) => cat.slug === slug)) {
      showToast('Kjo kategori ekziston tashmë');
      return;
    }
    try {
      await patchProducts({ action: 'add-category', name });
      newCategoryInput.value = '';
      renderCategoriesList();
      showToast(`Kategoria “${name}” u shtua`);
    } catch (err) {
      showToast(err.message || 'Gabim gjatë shtimit të kategorisë');
    }
  }

  document.getElementById('manage-categories-btn').addEventListener('click', () => {
    renderCategoriesList();
    newCategoryInput.value = '';
    categoriesDialog.showModal();
  });
  document.getElementById('close-categories-dialog').addEventListener('click', () => categoriesDialog.close());
  document.getElementById('add-category-confirm').addEventListener('click', addCategory);
  newCategoryInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addCategory();
    }
  });
  categoriesList.addEventListener('click', async (e) => {
    const editBtn = e.target.closest('[data-edit-category]');
    if (editBtn) {
      beginCategoryEdit(editBtn.dataset.editCategory);
      return;
    }

    const cancelBtn = e.target.closest('[data-cancel-category-edit]');
    if (cancelBtn) {
      renderCategoriesList();
      return;
    }

    const saveBtn = e.target.closest('[data-save-category]');
    if (saveBtn) {
      const row = saveBtn.closest('[data-category-slug]');
      const input = row && row.querySelector('.cat-edit-input');
      await renameCategory(saveBtn.dataset.saveCategory, input ? input.value : '');
      return;
    }

    const btn = e.target.closest('[data-delete-category]');
    if (!btn) return;
    const slug = btn.dataset.deleteCategory;
    const cat = getProductCategoryOptions().find((c) => c.slug === slug);
    if (!cat) return;
    if (!window.confirm(`Të fshihet kategoria “${decodeHtml(cat.name)}”?`)) return;
    try {
      await patchProducts({ action: 'delete-category', slug });
      renderCategoriesList();
      showToast('Kategoria u fshi');
    } catch (err) {
      showToast(err.message || 'Gabim gjatë fshirjes së kategorisë');
    }
  });
  // ---- Drag & drop reordering of categories ----
  let draggedCategorySlug = null;
  let dropTarget = null; // { row, after }

  function clearDropMarkers() {
    categoriesList
      .querySelectorAll('.drop-before, .drop-after')
      .forEach((el) => el.classList.remove('drop-before', 'drop-after'));
  }

  categoriesList.addEventListener('dragstart', (e) => {
    const row = e.target.closest && e.target.closest('li[data-category-slug]');
    if (!row || row.classList.contains('is-editing')) {
      e.preventDefault();
      return;
    }
    draggedCategorySlug = row.dataset.categorySlug;
    row.classList.add('is-dragging');
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', draggedCategorySlug);
    } catch (_) {}
  });

  categoriesList.addEventListener('dragover', (e) => {
    if (!draggedCategorySlug) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';

    // Auto-scroll the dialog body when near its edges.
    const scroller = categoriesList.closest('.dialog-body') || categoriesList.parentElement;
    if (scroller) {
      const rect = scroller.getBoundingClientRect();
      if (e.clientY < rect.top + 40) scroller.scrollTop -= 12;
      else if (e.clientY > rect.bottom - 40) scroller.scrollTop += 12;
    }

    const row = e.target.closest('li[data-category-slug]');
    clearDropMarkers();
    if (!row || row.dataset.categorySlug === draggedCategorySlug) {
      dropTarget = null;
      return;
    }
    const rect = row.getBoundingClientRect();
    const after = e.clientY > rect.top + rect.height / 2;
    row.classList.add(after ? 'drop-after' : 'drop-before');
    dropTarget = { row, after };
  });

  categoriesList.addEventListener('drop', async (e) => {
    if (!draggedCategorySlug) return;
    e.preventDefault();
    const target = dropTarget;
    const movedSlug = draggedCategorySlug;
    clearDropMarkers();
    if (!target) return;

    const slugs = getProductCategoryOptions().map((c) => c.slug);
    const from = slugs.indexOf(movedSlug);
    if (from === -1) return;
    slugs.splice(from, 1);
    let to = slugs.indexOf(target.row.dataset.categorySlug);
    if (to === -1) return;
    if (target.after) to += 1;
    slugs.splice(to, 0, movedSlug);

    try {
      await saveCategoryOrder(slugs);
      renderCategoriesList();
      showToast('Renditja e kategorive u ruajt');
    } catch (err) {
      showToast(err.message || 'Gabim gjatë ruajtjes së renditjes');
      renderCategoriesList();
    }
  });

  categoriesList.addEventListener('dragend', () => {
    draggedCategorySlug = null;
    dropTarget = null;
    clearDropMarkers();
    categoriesList
      .querySelectorAll('.is-dragging')
      .forEach((el) => el.classList.remove('is-dragging'));
  });

  categoriesList.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter') return;
    const input = e.target.closest('.cat-edit-input');
    if (!input) return;
    e.preventDefault();
    const row = input.closest('[data-category-slug]');
    const slug = row && row.dataset.categorySlug;
    if (!slug) return;
    await renameCategory(slug, input.value);
  });
  document.getElementById('add-post-btn').addEventListener('click', () => openPostEditor(-1));
  productSearch.addEventListener('input', renderProducts);

  const catPickerTrigger = document.getElementById('cat-picker-trigger');
  const catPickerMenu = document.getElementById('cat-picker-menu');
  const catPickerList = document.getElementById('cat-picker-list');
  let catPickerOpen = false;
  let pickerDragSlug = null;
  let pickerDrop = null;
  let suppressPickerClick = false;

  function openCatPicker() {
    if (!catPickerMenu || !productCategoryPicker) return;
    catPickerOpen = true;
    catPickerMenu.hidden = false;
    productCategoryPicker.classList.add('is-open');
    if (catPickerTrigger) catPickerTrigger.setAttribute('aria-expanded', 'true');
  }

  function closeCatPicker() {
    if (!catPickerMenu || !productCategoryPicker) return;
    catPickerOpen = false;
    catPickerMenu.hidden = true;
    productCategoryPicker.classList.remove('is-open');
    if (catPickerTrigger) catPickerTrigger.setAttribute('aria-expanded', 'false');
  }

  function clearPickerDropMarkers() {
    if (!catPickerList) return;
    catPickerList.querySelectorAll('.drop-before, .drop-after').forEach((el) => {
      el.classList.remove('drop-before', 'drop-after');
    });
  }

  if (catPickerTrigger) {
    catPickerTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      if (catPickerOpen) closeCatPicker();
      else openCatPicker();
    });
  }

  if (productCategoryPicker) {
    productCategoryPicker.addEventListener('click', (e) => {
      const option = e.target.closest('[data-category-slug]');
      if (!option || e.target.closest('.cat-picker-handle')) return;
      if (suppressPickerClick) return;
      selectedProductCategorySlug = option.dataset.categorySlug || '';
      closeCatPicker();
      renderProducts();
    });
  }

  document.addEventListener('click', (e) => {
    if (!catPickerOpen || !productCategoryPicker) return;
    if (productCategoryPicker.contains(e.target)) return;
    closeCatPicker();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && catPickerOpen) closeCatPicker();
  });

  if (catPickerList) {
    catPickerList.addEventListener('dragstart', (e) => {
      const row = e.target.closest('li[data-category-slug]');
      if (!row) {
        e.preventDefault();
        return;
      }
      pickerDragSlug = row.dataset.categorySlug;
      row.classList.add('is-dragging');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', pickerDragSlug); } catch (_) {}
    });

    catPickerList.addEventListener('dragover', (e) => {
      if (!pickerDragSlug) return;
      e.preventDefault();
      const row = e.target.closest('li[data-category-slug]');
      clearPickerDropMarkers();
      if (!row || row.dataset.categorySlug === pickerDragSlug) {
        pickerDrop = null;
        return;
      }
      const rect = row.getBoundingClientRect();
      const after = e.clientY > rect.top + rect.height / 2;
      row.classList.add(after ? 'drop-after' : 'drop-before');
      pickerDrop = { slug: row.dataset.categorySlug, after };
      const scroller = catPickerMenu;
      if (scroller) {
        const bounds = scroller.getBoundingClientRect();
        if (e.clientY < bounds.top + 36) scroller.scrollTop -= 12;
        else if (e.clientY > bounds.bottom - 36) scroller.scrollTop += 12;
      }
    });

    catPickerList.addEventListener('drop', async (e) => {
      if (!pickerDragSlug) return;
      e.preventDefault();
      const target = pickerDrop;
      const movedSlug = pickerDragSlug;
      clearPickerDropMarkers();
      if (!target) return;

      const slugs = getProductCategoryOptions().map((cat) => cat.slug);
      const from = slugs.indexOf(movedSlug);
      if (from === -1) return;
      slugs.splice(from, 1);
      let to = slugs.indexOf(target.slug);
      if (to === -1) return;
      if (target.after) to += 1;
      slugs.splice(to, 0, movedSlug);

      try {
        await saveCategoryOrder(slugs);
        renderCategoriesList();
        showToast('Renditja e kategorive u ruajt');
      } catch (err) {
        showToast(err.message || 'Gabim gjatë ruajtjes së renditjes');
      }
    });

    catPickerList.addEventListener('dragend', () => {
      suppressPickerClick = true;
      window.setTimeout(() => {
        suppressPickerClick = false;
      }, 0);
      pickerDragSlug = null;
      pickerDrop = null;
      clearPickerDropMarkers();
      catPickerList.querySelectorAll('.is-dragging').forEach((el) => el.classList.remove('is-dragging'));
    });
  }
  postSearch.addEventListener('input', renderPosts);

  document.querySelectorAll('.sidebar-link').forEach((tab) => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginError.hidden = true;
    try {
      setBusy(loginSubmitBtn, true, 'Duke u kyçur...');
      const res = await api('/api/login', {
        method: 'POST',
        body: JSON.stringify({ password: document.getElementById('password').value }),
      });
      setToken(res.token);
      loginScreen.hidden = true;
      app.hidden = false;
      await loadAll();
    } catch (err) {
      loginError.textContent = err.message;
      loginError.hidden = false;
    } finally {
      setBusy(loginSubmitBtn, false, 'Hyr në panel');
    }
  });

  logoutBtn.addEventListener('click', async () => {
    try {
      await api('/api/logout', { method: 'POST' });
    } catch {
      /* ignore */
    }
    setToken('');
    app.hidden = true;
    loginScreen.hidden = false;
    document.getElementById('password').value = '';
  });

  async function boot() {
    if (!token()) return;
    try {
      await api('/api/me');
      loginScreen.hidden = true;
      app.hidden = false;
      await loadAll();
    } catch (err) {
      setToken('');
      if (err.message && !err.message.includes('Sesioni skadoi')) {
        loginError.textContent = err.message;
        loginError.hidden = false;
      }
    }
  }

  boot();
})();