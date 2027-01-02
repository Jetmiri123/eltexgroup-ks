const KEYS = {
  products: 'live-products',
  posts: 'live-posts',
  orders: 'live-orders',
  submissions: 'live-submissions',
  users: 'live-users',
  requests: 'live-requests',
};

function sessionKey(token) {
  return 'session:' + token;
}

function getKv(env) {
  return env.ELTEX_DATA || env.KV || null;
}

async function fetchAssetJson(env, request, assetPath) {
  if (!env.ASSETS || !request) return null;
  const res = await env.ASSETS.fetch(new URL(assetPath, request.url).toString());
  if (!res.ok) return null;
  return res.json();
}

export async function ensureKvSeeded(env, request) {
  const kv = getKv(env);
  if (!kv || !request) return;

  const flag = await kv.get('_kv_seeded');
  if (flag === '1') return;

  const products = await fetchAssetJson(env, request, '/data/live-products.json');
  const posts = await fetchAssetJson(env, request, '/data/live-posts.json');
  const orders = await fetchAssetJson(env, request, '/data/live-orders.json');
  const submissions = await fetchAssetJson(env, request, '/data/live-submissions.json');
  const users = await fetchAssetJson(env, request, '/data/live-users.json');
  const requests = await fetchAssetJson(env, request, '/data/live-requests.json');

  if (!(await kv.get(KEYS.products)) && products) {
    await kv.put(KEYS.products, JSON.stringify(products, null, 2));
  }
  if (!(await kv.get(KEYS.posts)) && posts) {
    await kv.put(KEYS.posts, JSON.stringify(posts, null, 2));
  }
  if (!(await kv.get(KEYS.orders)) && orders) {
    await kv.put(KEYS.orders, JSON.stringify(orders, null, 2));
  }
  if (!(await kv.get(KEYS.submissions)) && submissions) {
    await kv.put(KEYS.submissions, JSON.stringify(submissions, null, 2));
  }
  if (!(await kv.get(KEYS.users)) && users) {
    await kv.put(KEYS.users, JSON.stringify(users, null, 2));
  }
  if (!(await kv.get(KEYS.requests)) && requests) {
    await kv.put(KEYS.requests, JSON.stringify(requests, null, 2));
  }

  await kv.put('_kv_seeded', '1');
}

export async function readJson(env, key) {
  const kv = getKv(env);
  if (!kv) return null;
  return kv.get(key, 'json');
}

export async function writeJson(env, key, data) {
  const kv = getKv(env);
  if (!kv) throw new Error('Storage not configured');
  await kv.put(key, JSON.stringify(data, null, 2));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Best-effort exclusive lock so two admin machines don't clobber the catalog.
// Cloudflare KV rejects expiration TTL below 60 seconds.
const LOCK_TTL_SEC = 60;

export async function withKvLock(env, lockKey, fn) {
  const kv = getKv(env);
  if (!kv) return fn();

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const now = Date.now();
    const currentLock = Number(await kv.get(lockKey)) || 0;
    if (currentLock > now) {
      await sleep(80 + Math.random() * 140);
      continue;
    }
    const token = String(now + LOCK_TTL_SEC * 1000);
    await kv.put(lockKey, token, { expirationTtl: LOCK_TTL_SEC });
    if (String(await kv.get(lockKey)) !== token) {
      await sleep(80 + Math.random() * 140);
      continue;
    }
    try {
      return await fn();
    } finally {
      try {
        await kv.delete(lockKey);
      } catch {
        // lock expires on its own
      }
    }
  }

  throw new Error('Dikush tjetër po ruan produktet. Provoni përsëri.');
}

async function readKvRaw(env, key) {
  const kv = getKv(env);
  if (!kv) return null;
  return kv.get(key);
}

function mergePostsWithAssets(kvPosts, assetPosts) {
  if (!Array.isArray(kvPosts) || !Array.isArray(assetPosts) || !assetPosts.length) {
    return kvPosts;
  }

  const assetBySlug = new Map(assetPosts.map((post) => [post.slug, post]));
  return kvPosts.map((post) => {
    const asset = assetBySlug.get(post.slug);
    if (asset?.image && asset.image !== post.image) {
      return { ...post, image: asset.image };
    }
    return post;
  });
}

export async function readProducts(env, request) {
  const raw = await readKvRaw(env, KEYS.products);
  if (raw !== null) {
    try {
      return JSON.parse(raw);
    } catch {
      return { products: [], categories: [] };
    }
  }

  const fromAssets = await fetchAssetJson(env, request, '/data/live-products.json');
  return fromAssets || { products: [], categories: [] };
}

export async function writeProducts(env, data) {
  await writeJson(env, KEYS.products, data);
}

export async function readPosts(env, request) {
  const raw = await readKvRaw(env, KEYS.posts);
  const fromAssets = await fetchAssetJson(env, request, '/data/live-posts.json');

  if (raw !== null) {
    try {
      const data = JSON.parse(raw);
      const posts = Array.isArray(data) ? data : [];
      return mergePostsWithAssets(posts, fromAssets);
    } catch {
      return fromAssets || [];
    }
  }

  return fromAssets || [];
}

export async function writePosts(env, data) {
  await writeJson(env, KEYS.posts, data);
}

export async function readOrders(env, request) {
  const raw = await readKvRaw(env, KEYS.orders);
  if (raw !== null) {
    try {
      const data = JSON.parse(raw);
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  const fromAssets = await fetchAssetJson(env, request, '/data/live-orders.json');
  return fromAssets || [];
}

export async function writeOrders(env, data) {
  await writeJson(env, KEYS.orders, data);
}

export async function readSubmissions(env, request) {
  const raw = await readKvRaw(env, KEYS.submissions);
  if (raw !== null) {
    try {
      const data = JSON.parse(raw);
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  const fromAssets = await fetchAssetJson(env, request, '/data/live-submissions.json');
  return fromAssets || [];
}

export async function writeSubmissions(env, data) {
  await writeJson(env, KEYS.submissions, data);
}

export async function readRequests(env, request) {
  const raw = await readKvRaw(env, KEYS.requests);
  if (raw !== null) {
    try {
      const data = JSON.parse(raw);
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  const fromAssets = await fetchAssetJson(env, request, '/data/live-requests.json');
  return fromAssets || [];
}

export async function writeRequests(env, data) {
  await writeJson(env, KEYS.requests, data);
}

export async function createSession(env, token) {
  const kv = getKv(env);
  if (!kv) return;
  const expires = Date.now() + 24 * 60 * 60 * 1000;
  await kv.put(sessionKey(token), String(expires), {
    expirationTtl: 86400,
  });
}

export async function isAuthed(env, req) {
  const kv = getKv(env);
  const token = getToken(req);
  if (!token || !kv) return false;
  const expires = Number(await kv.get(sessionKey(token)));
  if (!expires || expires < Date.now()) {
    if (expires) await kv.delete(sessionKey(token));
    return false;
  }
  return true;
}

export async function deleteSession(env, req) {
  const kv = getKv(env);
  const token = getToken(req);
  if (token && kv) await kv.delete(sessionKey(token));
}

function getToken(req) {
  const auth = req.headers.get('authorization') || '';
  return auth.startsWith('Bearer ') ? auth.slice(7) : '';
}

export async function loadDataWithFallback(env, assetPath, key, request) {
  const kv = await readJson(env, key);
  if (key === KEYS.posts) {
    const fromAssets = await fetchAssetJson(env, request, assetPath);
    if (Array.isArray(kv)) {
      return mergePostsWithAssets(kv, fromAssets);
    }
    if (fromAssets) return fromAssets;
  }

  if (kv) return kv;

  if (env.ASSETS) {
    const assetUrl = new URL(assetPath, request.url);
    const res = await env.ASSETS.fetch(assetUrl.toString());
    if (res.ok) return res.json();
  }

  return null;
}

export { KEYS, getToken, getKv };
