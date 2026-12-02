
(function() {
  const PAGE_ID = document.body.dataset.pageId || location.pathname;
  const DB_NAME = 'PricingV4GoodNotesDB';
  const STORE_NAME = 'annotations';
  let db = null;

  // Tool state
  let mode = 'scroll'; // 'scroll' | 'pen' | 'highlighter' | 'eraser'
  let color = '#ef4444';
  let size = 4;
  let isDrawing = false;
  let currentStroke = null;
  let strokes = [];
  let stickers = [];

  const workspace = document.getElementById('page-workspace');
  const canvas = document.getElementById('draw-canvas');
  const ctx = canvas.getContext('2d');
  const stickerLayer = document.getElementById('sticker-layer');
  const statusEl = document.getElementById('gn-status');
  const imgInput = document.getElementById('gn-img-input');

  function setStatus(msg) {
    if (statusEl) statusEl.textContent = msg;
  }

  // IndexedDB + localStorage fallback
  function openDB() {
    return new Promise((resolve) => {
      if (!window.indexedDB) return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const d = e.target.result;
        if (!d.objectStoreNames.contains(STORE_NAME)) {
          d.createObjectStore(STORE_NAME, { keyPath: 'pageId' });
        }
      };
      req.onsuccess = (e) => { db = e.target.result; resolve(db); };
      req.onerror = () => resolve(null);
    });
  }

  async function saveState() {
    const payload = { pageId: PAGE_ID, strokes, stickers, updatedAt: Date.now() };
    setStatus('Saving...');
    try {
      if (db) {
        await new Promise((res, rej) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put(payload);
          tx.oncomplete = () => res();
          tx.onerror = () => rej();
        });
      }
      try {
        localStorage.setItem('gn_v4_' + PAGE_ID, JSON.stringify(payload));
      } catch (_) {}
      setStatus('Saved on device ✓');
    } catch (err) {
      setStatus('Save error');
    }
  }

  async function loadState() {
    let data = null;
    if (db) {
      data = await new Promise((res) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(PAGE_ID);
        req.onsuccess = () => res(req.result || null);
        req.onerror = () => res(null);
      });
    }
    if (!data) {
      try {
        const raw = localStorage.getItem('gn_v4_' + PAGE_ID);
        if (raw) data = JSON.parse(raw);
      } catch (_) {}
    }
    if (data) {
      strokes = Array.isArray(data.strokes) ? data.strokes : [];
      stickers = Array.isArray(data.stickers) ? data.stickers : [];
    }
    renderStickers();
    resizeCanvas();
    setStatus(data ? 'Loaded ✓' : 'Ready');
  }

  // Resize canvas to cover entire scrollable workspace
  function resizeCanvas() {
    const rect = workspace.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = workspace.scrollWidth;
    const h = workspace.scrollHeight;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redrawAll();
  }

  function drawStroke(s) {
    if (!s.points || s.points.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (s.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = s.size * 3.5;
    } else if (s.tool === 'highlighter') {
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = 0.34;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.size * 4.2;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1.0;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.size;
    }
    ctx.beginPath();
    ctx.moveTo(s.points[0].x, s.points[0].y);
    for (let i = 1; i < s.points.length; i++) {
      ctx.lineTo(s.points[i].x, s.points[i].y);
    }
    if (s.points.length === 1) {
      ctx.lineTo(s.points[0].x + 0.1, s.points[0].y + 0.1);
    }
    ctx.stroke();
    ctx.restore();
  }

  function redrawAll() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of strokes) drawStroke(s);
    if (currentStroke) drawStroke(currentStroke);
  }

  function getPoint(e) {
    const rect = workspace.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (mode === 'scroll') return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    isDrawing = true;
    const pt = getPoint(e);
    currentStroke = { tool: mode, color, size: Number(size), points: [pt] };
    redrawAll();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!isDrawing || !currentStroke) return;
    e.preventDefault();
    currentStroke.points.push(getPoint(e));
    redrawAll();
  });

  function finishStroke() {
    if (!isDrawing) return;
    isDrawing = false;
    if (currentStroke) {
      strokes.push(currentStroke);
      currentStroke = null;
      redrawAll();
      saveState();
    }
  }
  canvas.addEventListener('pointerup', finishStroke);
  canvas.addEventListener('pointercancel', finishStroke);

  // Image Sticker Management (Insert via file, paste, or drag-and-drop)
  function addImageSticker(dataUrl, x, y) {
    const img = new Image();
    img.onload = () => {
      const maxW = 320;
      const ratio = img.width > maxW ? maxW / img.width : 1;
      const w = Math.max(80, Math.round(img.width * ratio));
      const h = Math.max(60, Math.round(img.height * ratio));
      const posX = x ?? Math.max(24, Math.round((workspace.clientWidth - w) / 2));
      const posY = y ?? Math.round(window.scrollY + 130);
      stickers.push({
        id: 'stk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        src: dataUrl,
        x: posX,
        y: posY,
        w,
        h
      });
      renderStickers();
      saveState();
      resizeCanvas();
    };
    img.src = dataUrl;
  }

  function handleImageFile(file, x, y) {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      // Compress large images slightly so localStorage/IndexedDB stays snappy
      const tempImg = new Image();
      tempImg.onload = () => {
        const maxDim = 1200;
        let w = tempImg.width, h = tempImg.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) { h = Math.round(h * maxDim / w); w = maxDim; }
          else { w = Math.round(w * maxDim / h); h = maxDim; }
        }
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(tempImg, 0, 0, w, h);
        addImageSticker(c.toDataURL('image/webp', 0.86), x, y);
      };
      tempImg.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  function renderStickers() {
    stickerLayer.innerHTML = '';
    stickers.forEach((stk) => {
      const el = document.createElement('div');
      el.className = 'gn-sticker';
      el.style.left = stk.x + 'px';
      el.style.top = stk.y + 'px';
      el.style.width = stk.w + 'px';
      el.style.height = stk.h + 'px';

      const img = document.createElement('img');
      img.src = stk.src;
      el.appendChild(img);

      const delBtn = document.createElement('button');
      delBtn.className = 'gn-sticker-del';
      delBtn.textContent = '×';
      delBtn.title = 'ลบรูปภาพ';
      delBtn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        stickers = stickers.filter(s => s.id !== stk.id);
        renderStickers();
        saveState();
      });
      el.appendChild(delBtn);

      const resBtn = document.createElement('div');
      resBtn.className = 'gn-sticker-resize';
      resBtn.textContent = '↘';
      resBtn.title = 'ลากเพื่อย่อ/ขยาย';
      el.appendChild(resBtn);

      // Drag move
      el.addEventListener('pointerdown', (e) => {
        if (e.target === resBtn || e.target === delBtn) return;
        e.stopPropagation();
        document.querySelectorAll('.gn-sticker').forEach(n => n.classList.remove('selected'));
        el.classList.add('selected');
        const startX = e.clientX, startY = e.clientY;
        const origX = stk.x, origY = stk.y;
        el.setPointerCapture(e.pointerId);

        const onMove = (mv) => {
          stk.x = Math.max(0, origX + (mv.clientX - startX));
          stk.y = Math.max(0, origY + (mv.clientY - startY));
          el.style.left = stk.x + 'px';
          el.style.top = stk.y + 'px';
        };
        const onUp = () => {
          el.removeEventListener('pointermove', onMove);
          el.removeEventListener('pointerup', onUp);
          saveState();
          resizeCanvas();
        };
        el.addEventListener('pointermove', onMove);
        el.addEventListener('pointerup', onUp);
      });

      // Drag resize
      resBtn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        const startX = e.clientX, startY = e.clientY;
        const origW = stk.w, origH = stk.h;
        const aspect = origW / origH;
        resBtn.setPointerCapture(e.pointerId);

        const onMove = (mv) => {
          const newW = Math.max(60, origW + (mv.clientX - startX));
          stk.w = Math.round(newW);
          stk.h = Math.round(newW / aspect);
          el.style.width = stk.w + 'px';
          el.style.height = stk.h + 'px';
        };
        const onUp = () => {
          resBtn.removeEventListener('pointermove', onMove);
          resBtn.removeEventListener('pointerup', onUp);
          saveState();
          resizeCanvas();
        };
        resBtn.addEventListener('pointermove', onMove);
        resBtn.addEventListener('pointerup', onUp);
      });

      stickerLayer.appendChild(el);
    });
  }

  // Paste image from clipboard (Ctrl+V / iPad Paste)
  window.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items || [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        handleImageFile(item.getAsFile());
      }
    }
  });

  // Drag and drop image file onto page
  workspace.addEventListener('dragover', (e) => e.preventDefault());
  workspace.addEventListener('drop', (e) => {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (file && file.type.startsWith('image/')) {
      const rect = workspace.getBoundingClientRect();
      handleImageFile(file, e.clientX - rect.left, e.clientY - rect.top);
    }
  });

  // Toolbar bindings
  function setMode(newMode) {
    mode = newMode;
    document.querySelectorAll('[data-tool]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tool === mode);
    });
    if (mode === 'scroll') {
      canvas.classList.remove('drawing-active');
    } else {
      canvas.classList.add('drawing-active');
    }
  }

  document.querySelectorAll('[data-tool]').forEach(btn => {
    btn.addEventListener('click', () => setMode(btn.dataset.tool));
  });

  document.querySelectorAll('.gn-swatch').forEach(sw => {
    sw.addEventListener('click', () => {
      color = sw.dataset.color;
      document.querySelectorAll('.gn-swatch').forEach(s => s.classList.remove('active'));
      sw.classList.add('active');
      if (mode === 'scroll' || mode === 'eraser') setMode('pen');
    });
  });

  const sizeSlider = document.getElementById('gn-size');
  if (sizeSlider) {
    sizeSlider.addEventListener('input', (e) => { size = e.target.value; });
  }

  document.getElementById('gn-undo')?.addEventListener('click', () => {
    if (strokes.length > 0) {
      strokes.pop();
      redrawAll();
      saveState();
    }
  });

  document.getElementById('gn-clear')?.addEventListener('click', () => {
    if (confirm('ล้างเส้นเขียนและรูปภาพทั้งหมดในหน้านี้ใช่ไหม? (เฉพาะเครื่องนี้)')) {
      strokes = [];
      stickers = [];
      renderStickers();
      redrawAll();
      saveState();
    }
  });

  document.getElementById('gn-add-img')?.addEventListener('click', () => imgInput.click());
  imgInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleImageFile(file);
    imgInput.value = '';
  });

  // Observe page height changes (e.g., when <details> or quiz answers expand)
  const ro = new ResizeObserver(() => resizeCanvas());
  ro.observe(workspace);
  window.addEventListener('resize', resizeCanvas);

  // Deselect stickers when tapping outside
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.gn-sticker')) {
      document.querySelectorAll('.gn-sticker').forEach(n => n.classList.remove('selected'));
    }
  });

  openDB().then(() => loadState());
})();

// Interactive MCQ Quiz Helper
function checkMcq(btn, isCorrect, expId) {
  const card = btn.closest('.mcq-card');
  if (card.dataset.answered === '1') return;
  card.dataset.answered = '1';
  btn.classList.add(isCorrect ? 'correct' : 'wrong');
  if (!isCorrect) {
    card.querySelectorAll('.mcq-opt').forEach(o => {
      if (o.dataset.correct === '1') o.classList.add('correct');
    });
  }
  const exp = document.getElementById(expId);
  if (exp) exp.style.display = 'block';
  updateQuizScore();
}

function updateQuizScore() {
  const total = document.querySelectorAll('.mcq-card').length;
  const answered = document.querySelectorAll('.mcq-card[data-answered="1"]').length;
  const correct = document.querySelectorAll('.mcq-opt.correct').length -
                  document.querySelectorAll('.mcq-card .mcq-opt.wrong').length;
  // Accurate count: cards that have a wrong click vs not
  let rightCount = 0;
  document.querySelectorAll('.mcq-card[data-answered="1"]').forEach(c => {
    if (!c.querySelector('.mcq-opt.wrong')) rightCount++;
  });
  const el = document.getElementById('quiz-score-text');
  if (el) el.textContent = `ทำแล้ว ${answered}/${total} ข้อ | ถูก ${rightCount} ข้อ`;
}
