/* Account login and cross-device sync for quiz answers and GoodNotes annotations. */
(function () {
  'use strict';

  const TABLE = 'pricing_study_sync';
  const ANSWER_PREFIX = 'pricing_guide_answers_';
  const LAST_USER_KEY = 'pricing_sync_last_user';
  const DEVICE_KEY = 'pricing_sync_device_id';
  const CACHE_PREFIX = 'pricing_sync_annotation_cache:';
  const LOCAL_ANNOTATION_PREFIX = 'gn_backup_';
  const config = window.PRICING_SYNC_CONFIG || {};
  let local = null;
  try { local = window.localStorage; } catch (_) {}
  const storagePrototype = window.Storage && window.Storage.prototype;
  const originalSetItem = storagePrototype && storagePrototype.setItem;
  const originalRemoveItem = storagePrototype && storagePrototype.removeItem;
  const timers = new Map();
  const liveWriters = new Map();

  let client = null;
  let user = null;
  let activeUserId = '';
  let channel = null;
  let applyingRemote = false;
  let busy = false;
  let modalOpen = false;
  let signupMode = false;
  let currentSessionPromise = Promise.resolve();

  function safeGet(key) {
    try { return local ? local.getItem(key) : null; } catch (_) { return null; }
  }

  function rawSet(key, value) {
    try { if (local) originalSetItem.call(local, key, String(value)); } catch (_) {}
  }

  function rawRemove(key) {
    try { if (local) originalRemoveItem.call(local, key); } catch (_) {}
  }

  function getDeviceId() {
    let id = safeGet(DEVICE_KEY);
    if (!id) {
      id = (window.crypto && crypto.randomUUID)
        ? crypto.randomUUID()
        : 'device_' + Date.now().toString(36) + Math.random().toString(36).slice(2);
      rawSet(DEVICE_KEY, id);
    }
    return id;
  }

  const deviceId = getDeviceId();

  function isConfigured() {
    return Boolean(config.projectUrl && config.publishableKey && window.supabase &&
      typeof window.supabase.createClient === 'function');
  }

  function answerStateKey(key) {
    return 'answers:' + key;
  }

  function annotationStateKey(id) {
    return 'annotations:' + id;
  }

  function liveStateKey(id) {
    return 'live:' + id;
  }

  function parseJson(value, fallback) {
    try { return JSON.parse(value); } catch (_) { return fallback; }
  }

  function showStatus(message, isError) {
    const status = document.getElementById('pricing-sync-status');
    if (status) {
      status.textContent = message;
      status.dataset.error = isError ? 'true' : 'false';
    }
  }

  function updateAccountButton() {
    const button = document.getElementById('pricing-sync-account');
    if (!button) return;
    button.textContent = user ? 'ซิงก์แล้ว · ' + user.email : 'เข้าสู่ระบบเพื่อซิงก์';
  }

  function buildUi() {
    if (document.getElementById('pricing-sync-ui')) return;

    const style = document.createElement('style');
    style.textContent = `
      #pricing-sync-ui { position:fixed; left:16px; bottom:18px; z-index:10002; font:600 14px/1.45 Inter,Sarabun,sans-serif; color:#0f172a; }
      #pricing-sync-account { border:1px solid rgba(255,255,255,.24); border-radius:999px; padding:10px 15px; background:#0f766e; color:#fff; font:inherit; box-shadow:0 8px 24px rgba(0,0,0,.24); cursor:pointer; max-width:min(72vw,340px); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      #pricing-sync-account:hover { background:#115e59; }
      #pricing-sync-shade { position:fixed; inset:0; z-index:10003; display:none; align-items:center; justify-content:center; padding:18px; background:rgba(15,23,42,.55); }
      #pricing-sync-shade.open { display:flex; }
      #pricing-sync-dialog { width:min(100%,420px); padding:22px; border-radius:18px; background:#fff; color:#0f172a; box-shadow:0 24px 70px rgba(0,0,0,.3); }
      #pricing-sync-dialog h2 { margin:0 0 6px; font-size:20px; }
      #pricing-sync-dialog p { margin:0 0 14px; color:#475569; font-size:14px; }
      #pricing-sync-dialog label { display:block; margin:12px 0 5px; font-size:13px; }
      #pricing-sync-dialog input { width:100%; padding:11px 12px; border:1px solid #cbd5e1; border-radius:9px; font:inherit; }
      #pricing-sync-dialog button { font:inherit; cursor:pointer; }
      #pricing-sync-submit { width:100%; margin-top:16px; padding:11px 14px; border:0; border-radius:9px; background:#0f766e; color:#fff; font-weight:700; }
      #pricing-sync-submit:disabled { opacity:.55; cursor:wait; }
      #pricing-sync-toggle, #pricing-sync-signout, #pricing-sync-close { border:0; background:transparent; color:#0f766e; padding:9px 0 0; }
      #pricing-sync-close { float:right; color:#475569; font-size:20px; padding:0 0 6px 12px; }
      #pricing-sync-status { min-height:20px; margin-top:12px; color:#475569; font-size:13px; }
      #pricing-sync-status[data-error="true"] { color:#b91c1c; }
      #pricing-sync-signout { display:none; }
      @media (max-width:640px) { #pricing-sync-ui { left:12px; bottom:12px; } #pricing-sync-account { padding:9px 12px; font-size:13px; } }
    `;
    document.head.appendChild(style);

    const host = document.createElement('div');
    host.id = 'pricing-sync-ui';
    host.innerHTML = `
      <button id="pricing-sync-account" type="button">เข้าสู่ระบบเพื่อซิงก์</button>
      <div id="pricing-sync-shade" role="dialog" aria-modal="true" aria-labelledby="pricing-sync-title">
        <div id="pricing-sync-dialog">
          <button id="pricing-sync-close" type="button" aria-label="ปิด">×</button>
          <h2 id="pricing-sync-title">ซิงก์ข้ามอุปกรณ์</h2>
          <p>เข้าสู่ระบบด้วยบัญชีเดียวกันบน iPad และคอมพิวเตอร์ เพื่อซิงก์คำตอบและลายเขียน</p>
          <form id="pricing-sync-form">
            <label for="pricing-sync-email">อีเมล</label>
            <input id="pricing-sync-email" type="email" autocomplete="email" required>
            <label for="pricing-sync-password">รหัสผ่าน</label>
            <input id="pricing-sync-password" type="password" autocomplete="current-password" minlength="8" required>
            <button id="pricing-sync-submit" type="submit">เข้าสู่ระบบ</button>
          </form>
          <button id="pricing-sync-toggle" type="button">ยังไม่มีบัญชี? สมัครสมาชิก</button>
          <button id="pricing-sync-signout" type="button">ออกจากระบบ</button>
          <div id="pricing-sync-status" aria-live="polite"></div>
        </div>
      </div>`;
    document.body.appendChild(host);

    const shade = document.getElementById('pricing-sync-shade');
    const form = document.getElementById('pricing-sync-form');
    const submit = document.getElementById('pricing-sync-submit');
    const toggle = document.getElementById('pricing-sync-toggle');
    const signout = document.getElementById('pricing-sync-signout');

    document.getElementById('pricing-sync-account').addEventListener('click', () => {
      modalOpen = true;
      shade.classList.add('open');
      updateAuthForm();
      if (!isConfigured()) {
        showStatus('ยังต้องตั้งค่า Publishable key ของ Supabase ก่อนใช้งาน', true);
      } else if (user) {
        showStatus('บัญชีนี้ซิงก์คำตอบและลายเขียนกับอุปกรณ์อื่นแล้ว');
      }
    });
    document.getElementById('pricing-sync-close').addEventListener('click', closeModal);
    shade.addEventListener('click', event => { if (event.target === shade) closeModal(); });
    toggle.addEventListener('click', () => {
      signupMode = !signupMode;
      updateAuthForm();
      showStatus(signupMode ? 'สมัครด้วยอีเมลและรหัสผ่านอย่างน้อย 8 ตัวอักษร' : '');
    });
    signout.addEventListener('click', async () => {
      if (!client) return;
      setBusy(true);
      const { error } = await client.auth.signOut();
      setBusy(false);
      if (error) showStatus(error.message, true);
      else showStatus('ออกจากระบบแล้ว ข้อมูลเดิมในเครื่องยังอยู่');
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!isConfigured() || !client) {
        showStatus('ยังต้องตั้งค่า Publishable key ของ Supabase ก่อนใช้งาน', true);
        return;
      }
      const email = document.getElementById('pricing-sync-email').value.trim();
      const password = document.getElementById('pricing-sync-password').value;
      setBusy(true);
      try {
        if (signupMode) {
          const { data, error } = await client.auth.signUp({
            email,
            password,
            options: { emailRedirectTo: window.location.origin }
          });
          if (error) throw error;
          if (!data.session) {
            showStatus('ส่งลิงก์ยืนยันไปที่อีเมลแล้ว เมื่อยืนยันแล้วให้เข้าสู่ระบบ');
          } else {
            showStatus('สร้างบัญชีแล้ว กำลังซิงก์ข้อมูล');
          }
        } else {
          const { error } = await client.auth.signInWithPassword({ email, password });
          if (error) throw error;
          showStatus('เข้าสู่ระบบแล้ว กำลังซิงก์ข้อมูล');
        }
      } catch (error) {
        showStatus(error && error.message ? error.message : 'เข้าสู่ระบบไม่สำเร็จ', true);
      } finally {
        setBusy(false);
      }
    });
    updateAccountButton();
    updateAuthForm();
  }

  function closeModal() {
    modalOpen = false;
    const shade = document.getElementById('pricing-sync-shade');
    if (shade) shade.classList.remove('open');
  }

  function updateAuthForm() {
    const form = document.getElementById('pricing-sync-form');
    const submit = document.getElementById('pricing-sync-submit');
    const toggle = document.getElementById('pricing-sync-toggle');
    const signout = document.getElementById('pricing-sync-signout');
    const title = document.getElementById('pricing-sync-title');
    if (!form || !submit || !toggle || !signout || !title) return;
    const configured = isConfigured();
    form.hidden = Boolean(user) || !configured;
    submit.textContent = signupMode ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ';
    toggle.hidden = Boolean(user) || !configured;
    signout.style.display = user ? 'inline-block' : 'none';
    title.textContent = user ? 'บัญชีที่กำลังซิงก์' : 'ซิงก์ข้ามอุปกรณ์';
    const email = document.getElementById('pricing-sync-email');
    const password = document.getElementById('pricing-sync-password');
    if (email) email.required = configured && !user;
    if (password) password.required = configured && !user;
  }

  function setBusy(value) {
    busy = value;
    const submit = document.getElementById('pricing-sync-submit');
    if (submit) submit.disabled = value;
  }

  async function clearLocalStudyData() {
    const remove = [];
    for (let i = 0; local && i < local.length; i++) {
      const key = local.key(i);
      if (key && (key.startsWith(ANSWER_PREFIX) || key.startsWith(LOCAL_ANNOTATION_PREFIX) ||
          key.startsWith(CACHE_PREFIX) || key === 'pricing_hub_progress')) remove.push(key);
    }
    applyingRemote = true;
    remove.forEach(rawRemove);
    applyingRemote = false;

    try {
      const openRequest = indexedDB.open('PricingV4GoodNotesDB', 1);
      await new Promise(resolve => {
        openRequest.onerror = () => resolve();
        openRequest.onsuccess = () => {
          const db = openRequest.result;
          if (db.objectStoreNames.contains('annotations')) {
            const tx = db.transaction('annotations', 'readwrite');
            tx.objectStore('annotations').clear();
            tx.oncomplete = resolve;
            tx.onerror = resolve;
          } else resolve();
        };
      });
    } catch (_) {}
  }

  function getAnnotationCache(id) {
    const raw = safeGet(CACHE_PREFIX + id);
    return raw ? parseJson(raw, null) : null;
  }

  function cacheAnnotation(id, value) {
    if (!value || typeof value !== 'object') return;
    rawSet(CACHE_PREFIX + id, JSON.stringify(value));
  }

  function normalizeValue(value) {
    return value && typeof value === 'object' ? value : {};
  }

  function annotationSyncPayload(value) {
    return {
      pageId: value.pageId,
      strokes: Array.isArray(value.strokes) ? value.strokes : [],
      pageSize: value.pageSize || null,
      updatedAt: Number(value.updatedAt || Date.now())
    };
  }

  async function upsertState(stateKey, data) {
    if (!client || !user || !stateKey) return;
    const { error } = await client.from(TABLE).upsert({
      user_id: user.id,
      state_key: stateKey,
      value: { origin: deviceId, data },
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id,state_key' });
    if (error) {
      console.warn('Pricing sync save failed:', error.message);
      showStatus('เชื่อมต่อได้ แต่บันทึกซิงก์ไม่สำเร็จ', true);
    }
  }

  function applyAnswer(key, value) {
    applyingRemote = true;
    rawSet(key, JSON.stringify(normalizeValue(value)));
    applyingRemote = false;
    if (typeof window.renderQuiz === 'function') window.renderQuiz();
    window.dispatchEvent(new CustomEvent('pricing-sync:answers-changed', { detail: { key } }));
  }

  function applyAnnotation(id, value) {
    if (!value || typeof value !== 'object') return;
    cacheAnnotation(id, value);
    const handler = window.pricingAnnotationRealtime;
    if (handler && handler.pageId === id && typeof handler.applySnapshot === 'function') {
      handler.applySnapshot(value);
    }
  }

  function applyLive(value, id) {
    const handler = window.pricingAnnotationRealtime;
    if (handler && handler.pageId === id && typeof handler.applyLive === 'function') {
      handler.applyLive(value);
    }
  }

  function handleRow(row) {
    if (!row || !row.state_key) return;
    const wrapper = row.value || {};
    if (wrapper.origin === deviceId) return;
    const value = wrapper.data;
    if (row.state_key.startsWith('answers:')) {
      const key = row.state_key.slice('answers:'.length);
      if (key.startsWith(ANSWER_PREFIX)) applyAnswer(key, value);
    } else if (row.state_key.startsWith('annotations:')) {
      const id = row.state_key.slice('annotations:'.length);
      applyAnnotation(id, value);
    } else if (row.state_key.startsWith('live:')) {
      applyLive(value, row.state_key.slice('live:'.length));
    }
  }

  function readLocalAnswer(key) {
    const raw = safeGet(key);
    if (!raw) return null;
    return parseJson(raw, null);
  }

  function readLocalAnnotations() {
    const values = new Map();
    for (let i = 0; local && i < local.length; i++) {
      const key = local.key(i);
      if (!key || !key.startsWith(LOCAL_ANNOTATION_PREFIX)) continue;
      const id = key.slice(LOCAL_ANNOTATION_PREFIX.length);
      const value = parseJson(safeGet(key), null);
      if (value && typeof value === 'object') values.set(id, value);
    }
    return values;
  }

  async function loadAndMerge(userId) {
    const { data: rows, error } = await client.from(TABLE)
      .select('state_key,value,updated_at')
      .eq('user_id', userId);
    if (error) throw error;

    const remote = new Map((rows || []).map(row => [row.state_key, row]));
    const localAnswers = [];
    for (let i = 0; local && i < local.length; i++) {
      const key = local.key(i);
      if (key && key.startsWith(ANSWER_PREFIX)) localAnswers.push(key);
    }

    for (const key of localAnswers) {
      const localValue = readLocalAnswer(key);
      const row = remote.get(answerStateKey(key));
      if (!row) {
        await upsertState(answerStateKey(key), normalizeValue(localValue));
        continue;
      }
      const remoteValue = normalizeValue(row.value && row.value.data);
      const merged = Object.assign({}, normalizeValue(localValue), remoteValue);
      applyAnswer(key, merged);
      if (JSON.stringify(merged) !== JSON.stringify(remoteValue)) {
        await upsertState(answerStateKey(key), merged);
      }
    }

    for (const [key, row] of remote) {
      if (key.startsWith('answers:')) {
        const answerKey = key.slice('answers:'.length);
        if (!safeGet(answerKey)) applyAnswer(answerKey, row.value && row.value.data);
      }
    }

    const localAnnotations = new Map(Array.from(readLocalAnnotations(), ([id, value]) => [id, annotationSyncPayload(value)]));
    const annotationRows = new Map();
    for (const [key, row] of remote) {
      if (key.startsWith('annotations:')) {
        annotationRows.set(key.slice('annotations:'.length), row);
      }
    }

    for (const [id, localValue] of localAnnotations) {
      const row = annotationRows.get(id);
      if (!row) {
        await upsertState(annotationStateKey(id), localValue);
        continue;
      }
      const remoteValue = row.value && row.value.data;
      if (Number(localValue.updatedAt || 0) > Number(remoteValue && remoteValue.updatedAt || 0)) {
        await upsertState(annotationStateKey(id), localValue);
      } else {
        applyAnnotation(id, remoteValue);
      }
    }

    for (const [id, row] of annotationRows) {
      if (!localAnnotations.has(id)) applyAnnotation(id, row.value && row.value.data);
    }

    if (window.renderQuiz && localAnswers.length) window.renderQuiz();
  }

  async function subscribe(userId) {
    if (channel) await client.removeChannel(channel);
    channel = client.channel('pricing-study-sync:' + userId)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: TABLE, filter: 'user_id=eq.' + userId
      }, payload => handleRow(payload.new))
      .subscribe(status => {
        if (status === 'SUBSCRIBED') showStatus('ซิงก์คำตอบและลายเขียนอยู่');
      });
  }

  async function handleSession(session) {
    const nextUser = session && session.user ? session.user : null;
    const nextId = nextUser ? nextUser.id : '';
    if (nextId === activeUserId) {
      user = nextUser;
      updateAccountButton();
      updateAuthForm();
      return;
    }

    user = nextUser;
    activeUserId = nextId;
    updateAccountButton();
    updateAuthForm();

    if (channel && client) {
      await client.removeChannel(channel);
      channel = null;
    }
    if (!user) {
      showStatus('เข้าสู่ระบบเพื่อซิงก์ข้อมูลข้ามอุปกรณ์');
      return;
    }

    client.realtime.setAuth(session.access_token);
    const previousUser = safeGet(LAST_USER_KEY);
    if (previousUser && previousUser !== user.id) await clearLocalStudyData();
    rawSet(LAST_USER_KEY, user.id);

    try {
      await loadAndMerge(user.id);
      await subscribe(user.id);
      showStatus('ซิงก์คำตอบและลายเขียนอยู่');
      if (modalOpen) updateAuthForm();
    } catch (error) {
      console.warn('Pricing sync load failed:', error && error.message);
      showStatus('เข้าสู่ระบบแล้ว แต่ดึงข้อมูลซิงก์ไม่สำเร็จ', true);
    }
  }

  function pageStateKey(type, id) {
    return type === 'annotation' ? annotationStateKey(id) : liveStateKey(id);
  }

  function startSync() {
    if (!isConfigured()) {
      showStatus('ยังต้องตั้งค่า Publishable key ของ Supabase ก่อนใช้งาน', true);
      return;
    }
    if (!client) {
      client = window.supabase.createClient(config.projectUrl, config.publishableKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
      client.auth.onAuthStateChange((_event, session) => {
        currentSessionPromise = currentSessionPromise.then(() => handleSession(session));
      });
      client.auth.getSession().then(({ data, error }) => {
        if (error) showStatus(error.message, true);
        currentSessionPromise = currentSessionPromise.then(() => handleSession(data && data.session));
      });
    }
  }

  function cloneStroke(stroke) {
    return {
      syncId: stroke.syncId,
      tool: stroke.tool,
      color: stroke.color,
      size: stroke.size,
      points: (stroke.points || []).map(point => ({ x: point.x, y: point.y }))
    };
  }

  function writeLiveStroke(id, stroke, finished) {
    if (!user || !client || !stroke) return;
    const annotation = window.pricingAnnotationRealtime;
    const data = {
      syncId: stroke.syncId,
      stroke: cloneStroke(stroke),
      pageSize: annotation && typeof annotation.getDocSize === 'function' ? annotation.getDocSize() : null,
      finished: Boolean(finished)
    };
    let writer = liveWriters.get(id);
    if (!writer) {
      writer = { pending: null, running: false };
      liveWriters.set(id, writer);
    }
    writer.pending = data;
    if (writer.running) return;

    writer.running = true;
    (async () => {
      while (writer.pending) {
        const next = writer.pending;
        writer.pending = null;
        try {
          await upsertState(pageStateKey('live', id), next);
        } catch (error) {
          console.warn('Pricing live sync failed:', error && error.message);
        }
      }
      writer.running = false;
      if (!writer.pending) liveWriters.delete(id);
    })().catch(error => {
      writer.running = false;
      liveWriters.delete(id);
      console.warn('Pricing live sync failed:', error && error.message);
    });
  }

  const api = {
    getCachedAnnotation: getAnnotationCache,
    async saveAnnotation(id, value) {
      const snapshot = annotationSyncPayload(value);
      cacheAnnotation(id, snapshot);
      await upsertState(annotationStateKey(id), snapshot);
    },
    beginStroke(id, stroke) {
      writeLiveStroke(id, stroke, false);
    },
    streamStroke(id, stroke) {
      const previous = timers.get(id);
      if (previous) {
        previous.stroke = cloneStroke(stroke);
        return;
      }
      const pending = { stroke: cloneStroke(stroke), timer: null };
      pending.timer = setTimeout(() => {
        timers.delete(id);
        writeLiveStroke(id, pending.stroke, false);
      }, 120);
      timers.set(id, pending);
    },
    endStroke(id, stroke) {
      const pending = timers.get(id);
      if (pending) clearTimeout(pending.timer);
      timers.delete(id);
      writeLiveStroke(id, stroke, true);
    }
  };

  window.pricingSync = api;

  if (storagePrototype && originalSetItem && originalRemoveItem) {
    storagePrototype.setItem = function (key, value) {
      const result = originalSetItem.call(this, key, value);
      if (this === local && !applyingRemote && typeof key === 'string' && key.startsWith(ANSWER_PREFIX)) {
        const payload = parseJson(String(value), {});
        upsertState(answerStateKey(key), normalizeValue(payload));
      }
      return result;
    };
    storagePrototype.removeItem = function (key) {
      const result = originalRemoveItem.call(this, key);
      if (this === local && !applyingRemote && typeof key === 'string' && key.startsWith(ANSWER_PREFIX)) {
        upsertState(answerStateKey(key), {});
      }
      return result;
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { buildUi(); startSync(); });
  } else {
    buildUi();
    startSync();
  }
})();
