import * as Y from 'yjs';
import * as awarenessProtocol from 'y-protocols/awareness';
import {
  ref, get, push, set, update, query, orderByKey, startAfter, onChildAdded, onChildChanged,
  onChildRemoved, onValue, onDisconnect, runTransaction, serverTimestamp,
} from 'firebase/database';
import { toB64, fromB64 } from './util.js';

const FLUSH_MS = 150;        // batch keystrokes into one write
const COMPACT_AFTER = 250;   // merge update log into the snapshot after this many entries

/**
 * Syncs a Y.Doc and its Awareness through Firebase Realtime Database.
 *   projects/<pid>/doc/snapshot        merged state (base64)
 *   projects/<pid>/doc/updates/<key>   incremental updates (base64)
 *   projects/<pid>/presence/<client>   awareness (cursors, names)
 */
export class RtdbProvider {
  constructor(db, pid, doc, awareness) {
    this.db = db;
    this.base = `projects/${pid}`;
    this.doc = doc;
    this.awareness = awareness;
    this.pending = [];
    this.timer = null;
    this.keys = [];          // update keys this client has applied (for compaction)
    this.own = new Set();    // keys written by this client (skip when echoed back)
    this.unsubs = [];
    this.connected = false;
    this.onStatus = () => {};
    this._onDocUpdate = this._onDocUpdate.bind(this);
    this._onAwareness = this._onAwareness.bind(this);
  }

  async connect() {
    const docRef = ref(this.db, `${this.base}/doc`);
    const val = (await get(docRef)).val() || {};
    const updates = val.updates || {};
    const keys = Object.keys(updates).sort();
    if (val.snapshot) Y.applyUpdate(this.doc, fromB64(val.snapshot), this);
    for (const k of keys) Y.applyUpdate(this.doc, fromB64(updates[k]), this);
    this.keys = keys;
    const last = keys[keys.length - 1];

    this.doc.on('update', this._onDocUpdate);
    const q = last
      ? query(ref(this.db, `${this.base}/doc/updates`), orderByKey(), startAfter(last))
      : query(ref(this.db, `${this.base}/doc/updates`), orderByKey());
    this.unsubs.push(onChildAdded(q, (snap) => {
      if (this.own.delete(snap.key)) return;
      this.keys.push(snap.key);
      Y.applyUpdate(this.doc, fromB64(snap.val()), this);
    }));

    // presence / awareness
    this.presRef = ref(this.db, `${this.base}/presence/${this.doc.clientID}`);
    const presList = ref(this.db, `${this.base}/presence`);
    const applyRemote = (snap) => {
      if (snap.key === String(this.doc.clientID)) return;
      const v = snap.val();
      if (v?.u) awarenessProtocol.applyAwarenessUpdate(this.awareness, fromB64(v.u), 'remote');
    };
    this.unsubs.push(onChildAdded(presList, applyRemote));
    this.unsubs.push(onChildChanged(presList, applyRemote));
    this.unsubs.push(onChildRemoved(presList, (snap) => {
      awarenessProtocol.removeAwarenessStates(this.awareness, [Number(snap.key)], 'remote');
    }));
    this.awareness.on('update', this._onAwareness);
    this.unsubs.push(onValue(ref(this.db, '.info/connected'), (s) => {
      this.connected = !!s.val();
      if (this.connected) {
        onDisconnect(this.presRef).remove();
        this._writePresence();
      }
      this.onStatus(this.connected);
    }));

    if (this.keys.length > COMPACT_AFTER) this.compact();
  }

  _onDocUpdate(update, origin) {
    if (origin === this) return;
    this.pending.push(update);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), FLUSH_MS);
  }

  flush() {
    clearTimeout(this.timer);
    if (!this.pending.length) return;
    const merged = Y.mergeUpdates(this.pending);
    this.pending = [];
    const r = push(ref(this.db, `${this.base}/doc/updates`));
    this.own.add(r.key);
    this.keys.push(r.key);
    set(r, toB64(merged)).catch((e) => console.error('sync write failed', e));
    if (this.keys.length > COMPACT_AFTER) this.compact();
  }

  /** Fold the update log into the snapshot. The snapshot is merged in a transaction, so nothing another client wrote is lost. */
  async compact() {
    if (this.compacting) return;
    this.compacting = true;
    try {
      const keys = this.keys.slice();
      const mine = Y.encodeStateAsUpdate(this.doc);
      await runTransaction(ref(this.db, `${this.base}/doc/snapshot`), (cur) =>
        toB64(cur ? Y.mergeUpdates([fromB64(cur), mine]) : mine));
      const del = {};
      for (const k of keys) del[`updates/${k}`] = null;
      await update(ref(this.db, `${this.base}/doc`), del);
      this.keys = this.keys.filter((k) => !keys.includes(k));
    } catch (e) {
      console.warn('compaction skipped', e);
    } finally {
      this.compacting = false;
    }
  }

  _onAwareness({ added, updated, removed }, origin) {
    if (origin === 'remote') return;
    const id = this.doc.clientID;
    if (![...added, ...updated, ...removed].includes(id)) return;
    if (this.presTimer) return;
    this.presTimer = setTimeout(() => { this.presTimer = null; this._writePresence(); }, 120);
  }

  _writePresence() {
    if (!this.presRef || this.destroyed) return;
    const u = awarenessProtocol.encodeAwarenessUpdate(this.awareness, [this.doc.clientID]);
    set(this.presRef, { u: toB64(u), t: serverTimestamp() }).catch(() => {});
  }

  destroy() {
    this.flush();
    this.destroyed = true;
    this.doc.off('update', this._onDocUpdate);
    this.awareness.off('update', this._onAwareness);
    this.unsubs.forEach((u) => u());
    if (this.presRef) set(this.presRef, null).catch(() => {});
  }
}
