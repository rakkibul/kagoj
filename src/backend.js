import * as Y from 'yjs';
import { Awareness } from 'y-protocols/awareness';
import { firebaseConfig } from './firebase-config.js';
import { buildDoc } from './projectdoc.js';
import { toB64, fromB64, emailKey, idb, colorFor } from './util.js';

/*
 Backend interface (both implementations):
   mode                       'firebase' | 'local'
   onUser(cb)                 cb(user|null)  user = {uid, name, email, photo}
   signIn() / signOut()
   watchProjects(cb)          cb([{id, name, owner, ownerName, updated, role}]) → unsubscribe
   watchInvites(cb)           cb([{pid, name, from}]) → unsubscribe
   createProject(name, files) → pid
   renameProject(pid, name) / deleteProject(pid) / leaveProject(pid)
   acceptInvite(pid) / declineInvite(pid)
   getSharing(pid)            {members:[{uid,name,email,photo,role}], invites:[{key,email}]}
   invite(pid, email) / cancelInvite(pid, key) / removeMember(pid, uid)
   openProject(pid)           session {doc, awareness, meta, role, blobs:{get,put,del}, onStatus(cb), touch(), destroy()}
*/

export async function createBackend() {
  return firebaseConfig ? createFirebaseBackend(firebaseConfig) : createLocalBackend();
}

function makeAwareness(doc, user) {
  const aw = new Awareness(doc);
  const name = user?.name || 'Guest';
  const color = colorFor(user?.uid || name);
  aw.setLocalStateField('user', { name, color, colorLight: color + '33', photo: user?.photo || null, uid: user?.uid });
  return aw;
}

/* ------------------------------------------------------------------ Firebase */

async function createFirebaseBackend(config) {
  const [{ initializeApp }, A, D, { RtdbProvider }] = await Promise.all([
    import('firebase/app'), import('firebase/auth'), import('firebase/database'), import('./rtdb-provider.js'),
  ]);
  const app = initializeApp(config);
  const auth = A.getAuth(app);
  const db = D.getDatabase(app);
  const { ref, get, update, onValue, push, serverTimestamp } = D;
  let user = null;

  const toUser = (u) => u && { uid: u.uid, name: u.displayName || u.email, email: (u.email || '').toLowerCase(), photo: u.photoURL };
  const me = () => { if (!user) throw new Error('Not signed in'); return user; };

  const metaCache = new Map();
  const loadMeta = async (pid) => {
    const s = await get(ref(db, `projects/${pid}/meta`)).catch(() => null);
    const v = s?.val();
    if (v) metaCache.set(pid, v);
    return v;
  };

  return {
    mode: 'firebase',
    onUser(cb) {
      return A.onAuthStateChanged(auth, (u) => {
        user = toUser(u);
        if (user) update(ref(db, `users/${user.uid}`), { name: user.name, email: user.email, photo: user.photo || null }).catch(() => {});
        cb(user);
      });
    },
    async signIn() {
      const provider = new A.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        await A.signInWithPopup(auth, provider);
      } catch (e) {
        if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') {
          await A.signInWithRedirect(auth, provider);
        } else if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') throw e;
      }
    },
    signOut: () => A.signOut(auth),

    watchProjects(cb) {
      const u = me();
      return onValue(ref(db, `userProjects/${u.uid}`), async (snap) => {
        const ids = Object.keys(snap.val() || {});
        const metas = await Promise.all(ids.map(loadMeta));
        cb(ids.map((id, i) => metas[i] && { id, ...metas[i], role: metas[i].owner === u.uid ? 'owner' : 'editor' })
          .filter(Boolean).sort((a, b) => (b.updated || 0) - (a.updated || 0)));
      });
    },
    watchInvites(cb) {
      const u = me();
      return onValue(ref(db, `invitesByEmail/${emailKey(u.email)}`), (snap) => {
        cb(Object.entries(snap.val() || {}).map(([pid, v]) => ({ pid, ...v })));
      }, () => cb([]));
    },

    async createProject(name, files, assets = {}) {
      const u = me();
      const pid = push(ref(db, 'projects')).key;
      const doc = buildDoc(files);
      const updates = {};
      const amap = doc.getMap('assets');
      for (const [path, { bytes, type }] of Object.entries(assets)) {
        const id = Math.random().toString(36).slice(2, 12);
        amap.set(path, { id, size: bytes.length, type });
        updates[`projects/${pid}/blobs/${id}`] = toB64(bytes);
      }
      const now = Date.now();
      Object.assign(updates, {
        [`projects/${pid}/members/${u.uid}`]: 'owner',
        [`projects/${pid}/meta`]: { name, owner: u.uid, ownerName: u.name, created: now, updated: now },
        [`projects/${pid}/doc/snapshot`]: toB64(Y.encodeStateAsUpdate(doc)),
        [`userProjects/${u.uid}/${pid}`]: true,
      });
      await update(ref(db), updates);
      return pid;
    },
    renameProject: (pid, name) => update(ref(db, `projects/${pid}/meta`), { name, updated: Date.now() }),
    async deleteProject(pid) {
      const [members, invites] = await Promise.all([
        get(ref(db, `projects/${pid}/members`)), get(ref(db, `projects/${pid}/invites`)),
      ]);
      const upd = { [`projects/${pid}`]: null };
      for (const uid of Object.keys(members.val() || {})) upd[`userProjects/${uid}/${pid}`] = null;
      for (const k of Object.keys(invites.val() || {})) upd[`invitesByEmail/${k}/${pid}`] = null;
      await update(ref(db), upd);
    },
    async leaveProject(pid) {
      const u = me();
      await update(ref(db), { [`projects/${pid}/members/${u.uid}`]: null, [`userProjects/${u.uid}/${pid}`]: null });
    },
    async acceptInvite(pid) {
      const u = me(); const k = emailKey(u.email);
      await update(ref(db), {
        [`projects/${pid}/members/${u.uid}`]: 'editor',
        [`userProjects/${u.uid}/${pid}`]: true,
      });
      await update(ref(db), { [`projects/${pid}/invites/${k}`]: null, [`invitesByEmail/${k}/${pid}`]: null });
    },
    async declineInvite(pid) {
      const k = emailKey(me().email);
      await update(ref(db), { [`projects/${pid}/invites/${k}`]: null, [`invitesByEmail/${k}/${pid}`]: null });
    },

    async getSharing(pid) {
      const [m, i] = await Promise.all([get(ref(db, `projects/${pid}/members`)), get(ref(db, `projects/${pid}/invites`))]);
      const members = await Promise.all(Object.entries(m.val() || {}).map(async ([uid, role]) => {
        const p = (await get(ref(db, `users/${uid}`)).catch(() => null))?.val() || {};
        return { uid, role, name: p.name || 'Unknown', email: p.email || '', photo: p.photo || null };
      }));
      members.sort((a, b) => (a.role === 'owner' ? -1 : b.role === 'owner' ? 1 : a.name.localeCompare(b.name)));
      const invites = Object.entries(i.val() || {}).map(([key, v]) => ({ key, email: v.email }));
      return { members, invites };
    },
    async invite(pid, email) {
      const u = me();
      const k = emailKey(email);
      const meta = metaCache.get(pid) || (await loadMeta(pid));
      await update(ref(db), {
        [`projects/${pid}/invites/${k}`]: { email: email.trim().toLowerCase(), by: u.uid, at: Date.now() },
        [`invitesByEmail/${k}/${pid}`]: { name: meta?.name || 'Project', from: u.name, at: Date.now() },
      });
    },
    cancelInvite: (pid, key) => update(ref(db), { [`projects/${pid}/invites/${key}`]: null, [`invitesByEmail/${key}/${pid}`]: null }),
    removeMember: (pid, uid) => update(ref(db), { [`projects/${pid}/members/${uid}`]: null, [`userProjects/${uid}/${pid}`]: null }),

    async openProject(pid) {
      const u = me();
      const role = (await get(ref(db, `projects/${pid}/members/${u.uid}`)).catch(() => null))?.val();
      if (!role) {
        const inv = (await get(ref(db, `invitesByEmail/${emailKey(u.email)}/${pid}`)).catch(() => null))?.val();
        const err = new Error(inv ? 'invited' : 'no-access');
        err.invite = inv && { pid, ...inv };
        throw err;
      }
      const meta = await loadMeta(pid);
      const doc = new Y.Doc();
      const awareness = makeAwareness(doc, u);
      const provider = new RtdbProvider(db, pid, doc, awareness);
      await provider.connect();
      const cache = new Map();
      let touchTimer;
      const metaUnsub = onValue(ref(db, `projects/${pid}/meta`), (s) => { if (s.val()) Object.assign(meta, s.val()); session.onMeta?.(meta); });
      const session = {
        doc, awareness, meta, role,
        blobs: {
          async get(id) {
            if (!cache.has(id)) {
              const v = (await get(ref(db, `projects/${pid}/blobs/${id}`))).val();
              cache.set(id, v ? fromB64(v) : null);
            }
            return cache.get(id);
          },
          async put(id, bytes) { cache.set(id, bytes); await update(ref(db, `projects/${pid}/blobs`), { [id]: toB64(bytes) }); },
          async del(id) { cache.delete(id); await update(ref(db, `projects/${pid}/blobs`), { [id]: null }); },
        },
        onStatus(cb) { provider.onStatus = cb; cb(provider.connected); },
        isRemote: (origin) => origin === provider,
        touch() {
          clearTimeout(touchTimer);
          touchTimer = setTimeout(() => update(ref(db, `projects/${pid}/meta`), { updated: serverTimestamp() }).catch(() => {}), 4000);
        },
        destroy() { clearTimeout(touchTimer); metaUnsub(); provider.destroy(); awareness.destroy(); doc.destroy(); },
      };
      return session;
    },
  };
}

/* ------------------------------------------------------------------ Local (no Firebase config) */

function createLocalBackend() {
  const store = idb('kagoj-local');
  const user = { uid: 'local', name: 'You', email: '', photo: null };
  const listeners = new Set();
  const notify = async () => { const list = await listLocal(); listeners.forEach((cb) => cb(list)); };
  const listLocal = async () => ((await store.get('projects')) || []).sort((a, b) => b.updated - a.updated);
  const saveList = (list) => store.set('projects', list);
  let signedIn = localStorage.getItem('kagoj-local-started') === '1';
  let userCb = () => {};

  return {
    mode: 'local',
    onUser(cb) { userCb = cb; cb(signedIn ? user : null); return () => {}; },
    async signIn() { signedIn = true; localStorage.setItem('kagoj-local-started', '1'); userCb(user); },
    async signOut() { signedIn = false; localStorage.removeItem('kagoj-local-started'); userCb(null); },
    watchProjects(cb) { listeners.add(cb); listLocal().then(cb); return () => listeners.delete(cb); },
    watchInvites(cb) { cb([]); return () => {}; },
    async createProject(name, files, assets = {}) {
      const pid = 'l' + Math.random().toString(36).slice(2, 10);
      const doc = buildDoc(files);
      const amap = doc.getMap('assets');
      for (const [path, { bytes, type }] of Object.entries(assets)) {
        const id = Math.random().toString(36).slice(2, 12);
        amap.set(path, { id, size: bytes.length, type });
        await store.set(`blob:${pid}:${id}`, bytes);
      }
      await store.set(`doc:${pid}`, Y.encodeStateAsUpdate(doc));
      const now = Date.now();
      await saveList([...(await listLocal()), { id: pid, name, owner: 'local', ownerName: 'You', created: now, updated: now, role: 'owner' }]);
      notify();
      return pid;
    },
    async renameProject(pid, name) {
      await saveList((await listLocal()).map((p) => (p.id === pid ? { ...p, name, updated: Date.now() } : p))); notify();
    },
    async deleteProject(pid) {
      await saveList((await listLocal()).filter((p) => p.id !== pid));
      await store.del(`doc:${pid}`);
      for (const k of await store.keys()) if (String(k).startsWith(`blob:${pid}:`)) await store.del(k);
      notify();
    },
    leaveProject: async () => {}, acceptInvite: async () => {}, declineInvite: async () => {},
    getSharing: async () => ({ members: [{ ...user, role: 'owner' }], invites: [] }),
    invite: async () => { throw new Error('Sharing needs Firebase. See SETUP.md.'); },
    cancelInvite: async () => {}, removeMember: async () => {},

    async openProject(pid) {
      const meta = (await listLocal()).find((p) => p.id === pid);
      if (!meta) throw new Error('no-access');
      const doc = new Y.Doc();
      const state = await store.get(`doc:${pid}`);
      if (state) Y.applyUpdate(doc, state);
      const awareness = makeAwareness(doc, user);
      let t;
      const save = () => store.set(`doc:${pid}`, Y.encodeStateAsUpdate(doc));
      const onUpd = () => { clearTimeout(t); t = setTimeout(save, 400); };
      doc.on('update', onUpd);
      return {
        doc, awareness, meta, role: 'owner',
        blobs: {
          get: (id) => store.get(`blob:${pid}:${id}`),
          put: (id, bytes) => store.set(`blob:${pid}:${id}`, bytes),
          del: (id) => store.del(`blob:${pid}:${id}`),
        },
        onStatus(cb) { cb(true); },
        isRemote: () => false,
        async touch() {
          await saveList((await listLocal()).map((p) => (p.id === pid ? { ...p, updated: Date.now() } : p)));
        },
        destroy() { clearTimeout(t); save(); doc.off('update', onUpd); awareness.destroy(); doc.destroy(); },
      };
    },
  };
}
