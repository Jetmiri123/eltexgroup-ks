(function () {
  const utils = window.EltexProducts;
  if (!utils) return;

  const HOME_COUNT = 4;
  let cachedProducts = [];

  function scoreFor(product, byId, bySlug) {
    return byId.get(String(product.id)) || bySlug.get(String(product.slug || '')) || null;
  }

  function pickPopularProducts(products, ranking) {
    const byId = new Map();
    const bySlug = new Map();
    (ranking || []).forEach((entry) => {
      const score = {
        qty: Number(entry.qty) || 0,
        orders: Number(entry.orders) || 0,
      };
      if (!score.qty) return;
      if (entry.id) byId.set(String(entry.id), score);
      if (entry.slug) bySlug.set(String(entry.slug), score);
    });

    const ranked = products
      .map((product, index) => {
        const score = scoreFor(product, byId, bySlug);
        return {
          product,
          index,
          qty: score ? score.qty : 0,
          orders: score ? score.orders : 0,
        };
      })
      .filter((item) => item.qty > 0)
      .sort((a, b) => b.qty - a.qty || b.orders - a.orders || a.index - b.index);

    const picked = [];
    const seen = new Set();
    ranked.forEach((item) => {
      if (picked.length >= HOME_COUNT) return;
      picked.push(item.product);
      seen.add(String(item.product.id));
    });
    // Keep the four-card row filled when fewer products have been ordered.
    products.forEach((product) => {
      if (picked.length >= HOME_COUNT) return;
      if (seen.has(String(product.id))) return;
      picked.push(product);
      seen.add(String(product.id));
    });
    return picked;
  }

  function renderHomeProducts(products) {
    const grid = document.getElementById('home-products-grid');
    if (!grid) return;

    cachedProducts = products;

    grid.innerHTML = products
      .map((product) =>
        utils.renderCatalogCard(product, {
          className: 'home-product-card',
          addAttr: 'data-home-add',
        })
      )
      .join('');

    grid.querySelectorAll('[data-home-add]').forEach((button) => {
      button.addEventListener('click', (event) => {
        event.preventDefault();
        const id = String(button.dataset.homeAdd || '');
        const product = products.find((item) => String(item.id) === id);
        if (product && window.EltexCart) {
          window.EltexCart.add(utils.cartPayload(product));
        }
      });
    });
  }

  function loadPopularRanking() {
    return fetch('/api/popular', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { products: [] }))
      .then((data) => (data && Array.isArray(data.products) ? data.products : []))
      .catch(() => []);
  }

  document.addEventListener('DOMContentLoaded', () => {
    Promise.all([utils.loadProducts(), loadPopularRanking()])
      .then(([products, ranking]) => {
        window.EltexHomeProducts = products;
        renderHomeProducts(pickPopularProducts(products, ranking));
      })
      .catch(() => {
        window.EltexHomeProducts = [];
      });
  });

  document.addEventListener('eltex-auth-ready', () => {
    if (cachedProducts.length) renderHomeProducts(cachedProducts);
  });
})();
