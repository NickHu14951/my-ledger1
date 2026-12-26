(function (global) {
  'use strict';

  const LedgerApp = (global.LedgerApp = global.LedgerApp || {});
  const DB_VERSION = 1;
  const STORES = ['accounts', 'categories', 'transactions', 'budgets', 'settings'];

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function hasMeaningfulData(data) {
    if (!data) return false;
    if (Array.isArray(data.transactions) && data.transactions.length > 0) return true;
    if (Array.isArray(data.budgets) && data.budgets.length > 0) return true;
    if (Array.isArray(data.accounts) && data.accounts.some((a) => Number(a.initialBalance) !== 0)) return true;
    if (Array.isArray(data.accounts) && data.accounts.length !== LedgerApp.defaults.DEFAULT_ACCOUNTS.length) return true;
    return false;
  }

  function createDatabase(dbName, options) {
    const opts = options || {};
    const name = dbName || 'MyLedgerDB';
    const lsKey = `${name}_mirror_v1`;
    let dbInstance = null;
    let idbAvailable = false;
    let serverSyncEnabled = false;
    let serverFilePath = '';
    let lastSavedAt = null;
    let lastSaveError = null;
    let statusListeners = [];
    let syncQueue = Promise.resolve();

    function notifyStatus() {
      const info = getStorageInfo();
      statusListeners.forEach((fn) => {
        try { fn(info); } catch (_) {}
      });
    }

    function loadLocalMirror() {
      try {
        const raw = global.localStorage.getItem(lsKey);
        if (raw) return JSON.parse(raw);
      } catch (_) {}
      return null;
    }

    function saveLocalMirror(state) {
      try {
        global.localStorage.setItem(lsKey, JSON.stringify(state));
        return true;
      } catch (err) {
        console.warn('LocalStorage mirror write failed:', err);
        return false;
      }
    }

    function defaultPayload() {
      return {
        accounts: clone(LedgerApp.defaults.DEFAULT_ACCOUNTS),
        categories: clone(LedgerApp.defaults.DEFAULT_CATEGORIES),
        transactions: [],
        budgets: [],
        settings: clone(LedgerApp.defaults.DEFAULT_SETTINGS)
      };
    }

    function normalizePayload(payload) {
      const p = payload || {};
      return {
        accounts: clone(Array.isArray(p.accounts) && p.accounts.length ? p.accounts : LedgerApp.defaults.DEFAULT_ACCOUNTS)
          .sort((a, b) => (a.order || 0) - (b.order || 0)),
        categories: clone(Array.isArray(p.categories) && p.categories.length ? p.categories : LedgerApp.defaults.DEFAULT_CATEGORIES)
          .sort((a, b) => (a.order || 0) - (b.order || 0)),
        transactions: clone(Array.isArray(p.transactions) ? p.transactions : []),
        budgets: clone(Array.isArray(p.budgets) ? p.budgets : []),
        settings: Object.assign({}, clone(LedgerApp.defaults.DEFAULT_SETTINGS), clone(p.settings || {}))
      };
    }

    function openIDB() {
      return new Promise((resolve, reject) => {
        if (!('indexedDB' in global)) {
          reject(new Error('IndexedDB unavailable'));
          return;
        }
        const req = global.indexedDB.open(name, DB_VERSION);
        req.onupgradeneeded = (event) => {
          const db = event.target.result;
          STORES.forEach((storeName) => {
            if (!db.objectStoreNames.contains(storeName)) {
              const keyPath = storeName === 'settings' ? 'key' : 'id';
              const store = db.createObjectStore(storeName, { keyPath });
              if (storeName === 'transactions') {
                store.createIndex('by_date', 'date', { unique: false });
                store.createIndex('by_account', 'accountId', { unique: false });
                store.createIndex('by_currency', 'currency', { unique: false });
              }
            }
          });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
      });
    }

    function idbGetAll(storeName) {
      return new Promise((resolve, reject) => {
        const tx = dbInstance.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    }

    function idbPut(storeName, record) {
      return new Promise((resolve, reject) => {
        const tx = dbInstance.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(record);
        tx.oncomplete = () => resolve(record);
        tx.onerror = () => reject(tx.error);
      });
    }

    function idbDelete(storeName, key) {
      return new Promise((resolve, reject) => {
        const tx = dbInstance.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }

    function idbBulkReplace(payload) {
      return new Promise((resolve, reject) => {
        const tx = dbInstance.transaction(STORES, 'readwrite');
        STORES.forEach((storeName) => {
          const store = tx.objectStore(storeName);
          store.clear();
          if (storeName === 'settings') {
            const settingsObj = payload.settings || {};
            Object.keys(settingsObj).forEach((k) => {
              store.put({ key: k, value: settingsObj[k] });
            });
          } else {
            const list = payload[storeName] || [];
            list.forEach((item) => store.put(item));
          }
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }

    async function readFromIDB() {
      if (!idbAvailable || !dbInstance) return null;
      try {
        const [accounts, categories, transactions, budgets, settingsRows] = await Promise.all([
          idbGetAll('accounts'),
          idbGetAll('categories'),
          idbGetAll('transactions'),
          idbGetAll('budgets'),
          idbGetAll('settings')
        ]);
        if (!accounts || accounts.length === 0) return null;
        const settings = clone(LedgerApp.defaults.DEFAULT_SETTINGS);
        settingsRows.forEach((row) => {
          settings[row.key] = row.value;
        });
        return normalizePayload({ accounts, categories, transactions, budgets, settings });
      } catch (err) {
        console.warn('IDB read failed:', err);
        return null;
      }
    }

    async function probeServerData() {
      if (opts.disableServerSync) return null;
      if (!global.fetch) return null;
      const proto = global.location && global.location.protocol;
      if (proto !== 'http:' && proto !== 'https:') return null;

      try {
        const res = await global.fetch('./api/data', {
          method: 'GET',
          cache: 'no-store'
        });
        if (!res.ok) return null;
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) return null;
        const json = await res.json();
        if (typeof json.exists !== 'boolean') return null;
        return json;
      } catch (_) {
        return null;
      }
    }

    function pushToServer(stateSnapshot) {
      if (!serverSyncEnabled || opts.disableServerSync) return Promise.resolve();
      const body = JSON.stringify(stateSnapshot, null, 2);

      syncQueue = syncQueue.then(async () => {
        try {
          const res = await global.fetch('./api/data', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
            body
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const json = await res.json();
          lastSavedAt = json.savedAt || new Date().toISOString();
          lastSaveError = null;
          notifyStatus();
        } catch (err) {
          lastSaveError = err && err.message ? err.message : '無法連線至本機存檔伺服器';
          console.error('Server disk save failed:', err);
          notifyStatus();
        }
      });

      return syncQueue;
    }

    async function persistSnapshot(snapshot) {
      const normalized = normalizePayload(snapshot);
      saveLocalMirror(normalized);
      if (idbAvailable && dbInstance) {
        try {
          await idbBulkReplace(normalized);
        } catch (err) {
          console.warn('IDB sync write failed:', err);
        }
      }
      if (serverSyncEnabled) {
        await pushToServer(normalized);
      } else {
        lastSavedAt = new Date().toISOString();
        notifyStatus();
      }
      return normalized;
    }

    async function requestPersistentBrowserStorage() {
      try {
        if (navigator.storage && navigator.storage.persist) {
          await navigator.storage.persist();
        }
      } catch (_) {}
    }

    async function init() {
      requestPersistentBrowserStorage();

      try {
        dbInstance = await openIDB();
        idbAvailable = true;
      } catch (err) {
        console.warn('IndexedDB unavailable, using LocalStorage mirror:', err);
        idbAvailable = false;
      }

      const idbData = await readFromIDB();
      const mirrorRaw = loadLocalMirror();
      const mirrorData = mirrorRaw ? normalizePayload(mirrorRaw) : null;

      // Pick the richest local copy if one storage was cleared
      let localData = idbData;
      if (!localData && mirrorData) {
        localData = mirrorData;
      } else if (localData && mirrorData && !hasMeaningfulData(localData) && hasMeaningfulData(mirrorData)) {
        localData = mirrorData;
      }

      const serverProbe = await probeServerData();
      if (serverProbe) {
        serverSyncEnabled = true;
        serverFilePath = serverProbe.filePath || '';

        if (serverProbe.exists && serverProbe.data) {
          const serverData = normalizePayload(serverProbe.data);
          // If server file exists and has data (or local has nothing), trust server disk file
          if (hasMeaningfulData(serverData) || !hasMeaningfulData(localData)) {
            lastSavedAt = serverProbe.updatedAt || new Date().toISOString();
            saveLocalMirror(serverData);
            if (idbAvailable && dbInstance) {
              await idbBulkReplace(serverData);
            }
            notifyStatus();
            return serverData;
          }
          // Rare migration case: server file was empty defaults while browser already had user records
          const migrated = await persistSnapshot(localData);
          return migrated;
        } else {
          // Server disk file does not exist yet: seed disk file from localData or defaults
          const initial = localData || defaultPayload();
          const saved = await persistSnapshot(initial);
          return saved;
        }
      }

      // No local server API (pure static PWA or file://)
      serverSyncEnabled = false;
      const resolved = localData || defaultPayload();
      saveLocalMirror(resolved);
      if (idbAvailable && dbInstance) {
        await idbBulkReplace(resolved);
      }
      notifyStatus();
      return resolved;
    }

    async function getAll() {
      const idbData = await readFromIDB();
      if (idbData) return idbData;
      const mirror = loadLocalMirror();
      if (mirror) return normalizePayload(mirror);
      return defaultPayload();
    }

    async function afterMutation() {
      const latest = await getAll();
      saveLocalMirror(latest);
      if (serverSyncEnabled) {
        await pushToServer(latest);
      } else {
        lastSavedAt = new Date().toISOString();
        notifyStatus();
      }
      return latest;
    }

    async function putItem(storeName, item) {
      if (idbAvailable && dbInstance) {
        await idbPut(storeName, item);
      } else {
        const data = await getAll();
        const arr = data[storeName] || [];
        const idx = arr.findIndex((x) => x.id === item.id);
        if (idx >= 0) arr[idx] = clone(item);
        else arr.push(clone(item));
        data[storeName] = arr;
        saveLocalMirror(data);
      }
      await afterMutation();
      return item;
    }

    async function deleteItem(storeName, id) {
      if (idbAvailable && dbInstance) {
        await idbDelete(storeName, id);
      } else {
        const data = await getAll();
        data[storeName] = (data[storeName] || []).filter((x) => x.id !== id);
        saveLocalMirror(data);
      }
      await afterMutation();
    }

    async function setSetting(key, value) {
      if (idbAvailable && dbInstance) {
        await idbPut('settings', { key, value });
      } else {
        const data = await getAll();
        data.settings = data.settings || {};
        data.settings[key] = clone(value);
        saveLocalMirror(data);
      }
      await afterMutation();
    }

    async function replaceAllData(payload) {
      return persistSnapshot(payload);
    }

    async function mergeData(payload) {
      const current = await getAll();
      const mergeById = (existing, incoming) => {
        const map = new Map();
        existing.forEach((item) => map.set(item.id, item));
        (incoming || []).forEach((item) => map.set(item.id, item));
        return Array.from(map.values());
      };

      return replaceAllData({
        accounts: mergeById(current.accounts, payload.accounts),
        categories: mergeById(current.categories, payload.categories),
        transactions: mergeById(current.transactions, payload.transactions),
        budgets: mergeById(current.budgets, payload.budgets),
        settings: Object.assign({}, current.settings, payload.settings || {})
      });
    }

    async function resetToDefaults() {
      return replaceAllData(defaultPayload());
    }

    function getStorageMode() {
      if (serverSyncEnabled) return 'disk-file';
      const proto = global.location && global.location.protocol;
      if (proto === 'file:') return 'file-local';
      return idbAvailable ? 'indexeddb' : 'localstorage';
    }

    function getStorageInfo() {
      return {
        mode: getStorageMode(),
        serverSyncEnabled,
        serverFilePath,
        lastSavedAt,
        lastSaveError
      };
    }

    function onStatusChange(fn) {
      if (typeof fn === 'function') statusListeners.push(fn);
    }

    function close() {
      if (dbInstance) {
        dbInstance.close();
        dbInstance = null;
      }
    }

    return {
      init,
      getAll,
      putAccount: (acc) => putItem('accounts', acc),
      deleteAccount: (id) => deleteItem('accounts', id),
      putCategory: (cat) => putItem('categories', cat),
      deleteCategory: (id) => deleteItem('categories', id),
      putTransaction: (tx) => putItem('transactions', tx),
      deleteTransaction: (id) => deleteItem('transactions', id),
      putBudget: (b) => putItem('budgets', b),
      deleteBudget: (id) => deleteItem('budgets', id),
      setSetting,
      replaceAllData,
      mergeData,
      resetToDefaults,
      getStorageMode,
      getStorageInfo,
      onStatusChange,
      close
    };
  }

  LedgerApp.createDatabase = createDatabase;
  LedgerApp.db = createDatabase('MyLedgerDB');
})(window);
