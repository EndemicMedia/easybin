/**
 * EasyBin History Image Store (IndexedDB)
 *
 * Stores scan-history thumbnail images in IndexedDB rather than localStorage,
 * freeing the limited 5–10 MB localStorage quota from large base64 blobs.
 *
 * Falls back gracefully (no-op) when IndexedDB is unavailable.
 * Loads before app.js via a deferred <script> tag.
 */
(function () {
    'use strict';

    const cfg = window.AppConfig || {};
    const DB_NAME    = cfg.IDB_DB_NAME      || 'easybin-history';
    const DB_VERSION = cfg.IDB_VERSION      || 1;
    const STORE      = cfg.IDB_STORE_IMAGES || 'images';

    let _db = null;

    function openDB() {
        return new Promise((resolve) => {
            if (_db) { resolve(_db); return; }
            if (typeof indexedDB === 'undefined') { resolve(null); return; }

            const req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains(STORE)) {
                    db.createObjectStore(STORE); // keyed by history entry id
                }
            };
            req.onsuccess = (e) => { _db = e.target.result; resolve(_db); };
            req.onerror   = (e) => { console.warn('[HistoryDB] open failed', e); resolve(null); };
        });
    }

    const HistoryDB = {
        /** Persist a thumbnail data-URL keyed by entry id. */
        async saveImage(id, dataUrl) {
            const db = await openDB();
            if (!db) return;
            return new Promise((resolve) => {
                const tx = db.transaction(STORE, 'readwrite');
                tx.objectStore(STORE).put(dataUrl, id);
                tx.oncomplete = resolve;
                tx.onerror    = (e) => { console.warn('[HistoryDB] saveImage failed', e); resolve(); };
            });
        },

        /** Retrieve a thumbnail (returns null if not found or IndexedDB unavailable). */
        async getImage(id) {
            const db = await openDB();
            if (!db) return null;
            return new Promise((resolve) => {
                const tx  = db.transaction(STORE, 'readonly');
                const req = tx.objectStore(STORE).get(id);
                req.onsuccess = () => resolve(req.result || null);
                req.onerror   = () => resolve(null);
            });
        },

        /** Remove the stored thumbnail for an entry (called on history pruning). */
        async deleteImage(id) {
            const db = await openDB();
            if (!db) return;
            return new Promise((resolve) => {
                const tx = db.transaction(STORE, 'readwrite');
                tx.objectStore(STORE).delete(id);
                tx.oncomplete = resolve;
                tx.onerror    = () => resolve();
            });
        },

        /**
         * One-time migration: move any base64 images still embedded inside
         * the localStorage history array into IndexedDB, then rewrite the
         * localStorage copy without the image blobs.
         * Safe to call multiple times.
         */
        async migrateFromLocalStorage(historyKey) {
            const raw = localStorage.getItem(historyKey);
            if (!raw) return;
            let history;
            try { history = JSON.parse(raw); } catch { return; }

            let changed = false;
            for (const entry of history) {
                if (entry.image) {
                    await this.saveImage(entry.id, entry.image);
                    delete entry.image; // strip from localStorage copy
                    changed = true;
                }
            }

            if (changed) {
                try {
                    localStorage.setItem(historyKey, JSON.stringify(history));
                    console.log('[HistoryDB] Migrated', history.length, 'entries from localStorage to IndexedDB');
                } catch (e) {
                    console.warn('[HistoryDB] migration localStorage rewrite failed', e);
                }
            }
        },
    };

    window.HistoryDB = HistoryDB;
})();
