/* Interactive Bilingual Pricing Study & Quiz Engine */
(function() {
  function initApp() {
    const chapterId = (document.body && document.body.dataset.chapter) || 'hub';
    const STORAGE_THEME = 'pricing_guide_theme';
    const STORAGE_LANG = 'pricing_guide_lang';
    const STORAGE_MODE = 'pricing_guide_exp_mode';
    const STORAGE_ANS = 'pricing_guide_answers_' + chapterId;

    // Safe Storage Wrapper (works even in strict file:// or private browsing modes)
    const memStore = {};
    function getStore(key) {
      try { return localStorage.getItem(key); } catch (e) { return memStore[key] || null; }
    }
    function setStore(key, val) {
      memStore[key] = val;
      try { localStorage.setItem(key, val); } catch (e) {}
    }
    function delStore(key) {
      delete memStore[key];
      try { localStorage.removeItem(key); } catch (e) {}
    }

    // Theme Initialization
    const savedTheme = getStore(STORAGE_THEME) || 'light';
    document.documentElement.setAttribute('data-theme', savedTheme);
    updateThemeBtn(savedTheme);

    window.toggleTheme = function() {
      const cur = document.documentElement.getAttribute('data-theme');
      const next = cur === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      setStore(STORAGE_THEME, next);
      updateThemeBtn(next);
    };

    function updateThemeBtn(theme) {
      const btn = document.getElementById('themeBtn');
      if (btn) btn.innerHTML = theme === 'dark' ? '☀️ Light' : '🌙 Dark';
    }

    function reorderBilingualContent(root) {
      const scope = root || document;
      scope.querySelectorAll('.th-text').forEach(th => {
        const en = th.nextElementSibling;
        if (en && en.classList.contains('en-text')) {
          th.parentNode.insertBefore(en, th);
        }
      });
    }

    // Language Toggle (Both / TH / EN)
    window.setLang = function(mode, save = true) {
      reorderBilingualContent(document);
      document.body.classList.remove('lang-th', 'lang-en');
      if (mode === 'th') document.body.classList.add('lang-th');
      if (mode === 'en') document.body.classList.add('lang-en');
      if (save) setStore(STORAGE_LANG, mode);
      document.querySelectorAll('[data-lang-btn]').forEach(b => {
        b.classList.toggle('active', b.dataset.langBtn === mode);
      });
    };
    const savedLang = getStore(STORAGE_LANG) || 'both';
    window.setLang(savedLang, false);

    // Explanation Mode Toggle (Simple Key vs Detailed Breakdown)
    let expMode = getStore(STORAGE_MODE) || 'detailed';
    window.setExpMode = function(mode) {
      expMode = mode;
      setStore(STORAGE_MODE, mode);
      document.querySelectorAll('[data-exp-btn]').forEach(b => {
        b.classList.toggle('active', b.dataset.expBtn === mode);
      });
      if (window.QUIZ_DATA) {
        const saved = getSavedAnswers();
        Object.keys(saved).forEach(idx => {
          renderFeedback(parseInt(idx, 10), saved[idx]);
        });
      }
    };

    function getSavedAnswers() {
      try {
        return JSON.parse(getStore(STORAGE_ANS) || '{}');
      } catch (e) {
        return {};
      }
    }

    function saveAnswer(qIdx, optIdx) {
      const saved = getSavedAnswers();
      saved[qIdx] = optIdx;
      setStore(STORAGE_ANS, JSON.stringify(saved));
      updateScoreBoard();
    }

    window.resetQuiz = function() {
      if (!confirm('ล้างคำตอบทั้งหมดของบทนี้ใช่ไหม? / Reset all answers for this chapter?')) return;
      delStore(STORAGE_ANS);
      window.renderQuiz();
      updateScoreBoard();
    };

    function updateScoreBoard() {
      if (!window.QUIZ_DATA) return;
      const saved = getSavedAnswers();
      const total = window.QUIZ_DATA.length;
      let answered = 0;
      let correct = 0;
      Object.keys(saved).forEach(k => {
        const idx = parseInt(k, 10);
        if (window.QUIZ_DATA[idx]) {
          answered++;
          if (saved[k] === window.QUIZ_DATA[idx].ans) correct++;
        }
      });
      const el = document.getElementById('scoreDisplay');
      if (el) {
        el.innerHTML = `ทำแล้ว <strong>${answered}/${total}</strong> ข้อ &bull; ถูก <strong>${correct}</strong> ข้อ (${answered ? Math.round((correct/answered)*100) : 0}%)`;
      }
      try {
        const hubProg = JSON.parse(getStore('pricing_hub_progress') || '{}');
        hubProg[chapterId] = { answered, correct, total };
        setStore('pricing_hub_progress', JSON.stringify(hubProg));
      } catch(e) {}
    }

    window.selectOption = function(qIdx, optIdx) {
      saveAnswer(qIdx, optIdx);
      const q = window.QUIZ_DATA[qIdx];
      const card = document.getElementById('q-card-' + qIdx);
      if (!card) return;
      const buttons = card.querySelectorAll('.opt-btn');
      buttons.forEach((btn, i) => {
        btn.classList.remove('correct', 'wrong');
        if (i === q.ans) btn.classList.add('correct');
        else if (i === optIdx && optIdx !== q.ans) btn.classList.add('wrong');
      });
      card.classList.remove('answered-correct', 'answered-wrong');
      card.classList.add(optIdx === q.ans ? 'answered-correct' : 'answered-wrong');
      renderFeedback(qIdx, optIdx);
    };

    function renderFeedback(qIdx, selectedIdx) {
      const q = window.QUIZ_DATA[qIdx];
      const fb = document.getElementById('fb-' + qIdx);
      if (!fb || !q) return;
      const isCorrect = selectedIdx === q.ans;
      const letters = ['A', 'B', 'C', 'D', 'E'];

      let html = `<div class="fb-status ${isCorrect ? 'ok' : 'no'}">
        ${isCorrect ? '✅ ถูกต้อง! / Correct!' : `❌ ยังไม่ถูก (คุณเลือก ${letters[selectedIdx]}) — คำตอบที่ถูกคือข้อ ${letters[q.ans]}`}
      </div>`;

      if (expMode === 'simple') {
        html += `<div>
          <div class="th-text"><strong>เฉลยสั้น:</strong> ข้อ <strong>${letters[q.ans]}</strong> — ${q.short_th}</div>
          <div class="en-text"><strong>Quick Answer:</strong> Option <strong>${letters[q.ans]}</strong> — ${q.short_en}</div>
        </div>`;
      } else {
        html += `<div>
          <div class="th-text"><strong>💡 ทำไมข้อ ${letters[q.ans]} จึงถูก:</strong> ${q.why_th}</div>
          <div class="en-text"><strong>💡 Why ${letters[q.ans]} is correct:</strong> ${q.why_en}</div>
        </div>`;
        html += `<div class="wrong-breakdown">
          <div class="th-text"><strong>🔍 วิเคราะห์ตัวเลือกที่ผิด (ทำไมข้ออื่นถึงไม่ใช่):</strong></div>
          <div class="en-text"><strong>🔍 Why the other options are incorrect:</strong></div>
          <ul>`;
        q.opts.forEach((opt, i) => {
          if (i !== q.ans) {
            const reasonTh = (q.wrong_th && q.wrong_th[i]) || 'ไม่ตรงกับหลักการหรือเงื่อนไขของโจทย์ข้อนี้';
            const reasonEn = (q.wrong_en && q.wrong_en[i]) || 'Does not match the principle or condition in this question.';
            html += `<li>
              <strong>ข้อ ${letters[i]}:</strong>
              <span class="th-text">${reasonTh}</span>
              <span class="en-text">${reasonEn}</span>
            </li>`;
          }
        });
        html += `</ul></div>`;
      }

      fb.innerHTML = html;
      reorderBilingualContent(fb);
      fb.classList.add('show');
    }

    window.renderQuiz = function() {
      const container = document.getElementById('quizContainer');
      if (!container || !window.QUIZ_DATA) return;
      const letters = ['A', 'B', 'C', 'D', 'E'];
      const saved = getSavedAnswers();

      document.querySelectorAll('[data-exp-btn]').forEach(b => {
        b.classList.toggle('active', b.dataset.expBtn === expMode);
      });

      container.innerHTML = window.QUIZ_DATA.map((q, idx) => {
        const userAns = saved[idx];
        const hasAns = userAns !== undefined;
        const cardClass = hasAns ? (userAns === q.ans ? 'answered-correct' : 'answered-wrong') : '';
        return `<div class="q-card ${cardClass}" id="q-card-${idx}">
          <div class="q-title">
            <span class="q-num">ข้อ ${idx + 1}</span>
            <span class="th-text">${q.q_th}</span>
            <div class="en-text">${q.q_en}</div>
          </div>
          <div class="options-list">
            ${q.opts.map((o, oIdx) => {
              let cls = 'opt-btn';
              if (hasAns) {
                if (oIdx === q.ans) cls += ' correct';
                else if (oIdx === userAns) cls += ' wrong';
              }
              return `<button type="button" class="${cls}" onclick="selectOption(${idx}, ${oIdx})">
                <span class="opt-letter">${letters[oIdx]}</span>
                <span>
                  <span class="th-text">${o.th}</span>
                  <div class="en-text">${o.en}</div>
                </span>
              </button>`;
            }).join('')}
          </div>
          <div class="feedback-box" id="fb-${idx}"></div>
        </div>`;
      }).join('');

      reorderBilingualContent(container);
      Object.keys(saved).forEach(k => {
        renderFeedback(parseInt(k, 10), saved[k]);
      });
      updateScoreBoard();
    };

    function renderFillBlanks() {
      const questions = window.FILL_BLANK_DATA;
      const quizSection = document.getElementById('quiz-section');
      if (!Array.isArray(questions) || !questions.length || !quizSection ||
          document.getElementById('fill-blank-section')) return;

      const section = document.createElement('section');
      section.className = 'card';
      section.id = 'fill-blank-section';
      section.innerHTML = '<h2>✍️ Fill in the Blank Practice / แบบฝึกหัดเติมคำ</h2>' +
        '<p><span class="en-text">Complete each sentence. English appears first, followed by a Thai translation. Answers may be entered in either language.</span>' +
        '<span class="th-text">เติมคำในแต่ละประโยค โดยแสดงภาษาอังกฤษก่อนคำแปลไทย พิมพ์คำตอบได้ทั้งภาษาอังกฤษหรือภาษาไทย</span></p>' +
        '<p class="fill-blank-score" id="fill-blank-score" aria-live="polite"></p>' +
        '<div id="fill-blank-container"></div>';
      quizSection.parentNode.insertBefore(section, quizSection);

      const container = section.querySelector('#fill-blank-container');
      const score = section.querySelector('#fill-blank-score');
      const results = [];

      function normalizeAnswer(value) {
        return String(value || '').normalize('NFKC').toLocaleLowerCase()
          .replace(/[^\p{L}\p{N}]/gu, '');
      }

      function updateScore() {
        const answered = results.filter(result => result !== undefined).length;
        const correct = results.filter(result => result === true).length;
        score.innerHTML = '<span class="en-text">Score: ' + correct + '/' + questions.length +
          ' correct · ' + answered + '/' + questions.length + ' answered</span>' +
          '<span class="th-text">คะแนน: ถูก ' + correct + '/' + questions.length +
          ' ข้อ · ตอบแล้ว ' + answered + '/' + questions.length + ' ข้อ</span>';
      }

      questions.forEach((question, index) => {
        const card = document.createElement('article');
        card.className = 'fill-blank-card';
        card.innerHTML = '<div class="q-title"><span class="q-num">Q' + (index + 1) + '</span>' +
          '<div class="fill-blank-prompts"><div class="en-text">' + question.en + '</div>' +
          '<div class="th-text">' + question.th + '</div></div></div>' +
          '<label class="fill-blank-entry"><span class="en-text">Your answer</span>' +
          '<span class="th-text">คำตอบของคุณ</span><input type="text" autocomplete="off" ' +
          'aria-label="Answer to fill-in-the-blank question ' + (index + 1) + '"></label>' +
          '<button type="button" class="btn btn-primary fill-blank-check">Check answer / ตรวจคำตอบ</button>' +
          '<div class="fill-blank-feedback" aria-live="polite"></div>';

        const input = card.querySelector('input');
        const checkButton = card.querySelector('.fill-blank-check');
        const feedback = card.querySelector('.fill-blank-feedback');

        function checkAnswer() {
          const entered = normalizeAnswer(input.value);
          if (!entered) {
            feedback.innerHTML = '<span class="en-text">Type an answer first.</span>' +
              '<span class="th-text">กรุณาพิมพ์คำตอบก่อน</span>';
            reorderBilingualContent(feedback);
            input.focus();
            return;
          }
          const accepted = question.answers.map(normalizeAnswer);
          const correct = accepted.includes(entered);
          results[index] = correct;
          card.classList.toggle('answered-correct', correct);
          card.classList.toggle('answered-wrong', !correct);
          feedback.innerHTML = correct
            ? '<strong class="en-text">✅ Correct!</strong><strong class="th-text">✅ ถูกต้อง!</strong>'
            : '<span class="en-text">Answer: <strong>' + question.answerEn + '</strong></span>' +
              '<span class="th-text">คำตอบ: <strong>' + question.answerTh + '</strong></span>';
          reorderBilingualContent(feedback);
          updateScore();
        }

        checkButton.addEventListener('click', checkAnswer);
        input.addEventListener('keydown', event => {
          if (event.key === 'Enter') checkAnswer();
        });
        container.appendChild(card);
      });

      reorderBilingualContent(section);
      updateScore();
    }

    if (window.QUIZ_DATA) {
      window.renderQuiz();
    }
    renderFillBlanks();

    if (chapterId === 'hub') {
      try {
        const hubProg = JSON.parse(getStore('pricing_hub_progress') || '{}');
        Object.keys(hubProg).forEach(ch => {
          const el = document.getElementById('prog-' + ch);
          if (el) {
            const p = hubProg[ch];
            el.textContent = `ทำแล้ว ${p.answered}/${p.total} ข้อ (ถูก ${p.correct})`;
          }
        });
      } catch(e) {}
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})();


/* === GoodNotes Annotation Engine (Per-Device IndexedDB + localStorage) === */
(function() {
  function initGoodNotes() {
    if (document.getElementById('gn-toolbar')) return;

    const PAGE_ID = (document.body && document.body.dataset.chapter)
      ? 'pricing_v4_' + document.body.dataset.chapter
      : 'pricing_v4_' + location.pathname;
    const DB_NAME = 'PricingV4GoodNotesDB';
    const STORE_NAME = 'annotations';
    let db = null;

    let mode = 'scroll'; // 'scroll' | 'pen' | 'highlighter' | 'eraser'
    let color = '#ef4444';
    let size = 4;
    let isDrawing = false;
    let strokeFrame = 0;
    let renderedPointCount = 0;
    let canvasScale = 1;
    let currentStroke = null;
    let strokes = [];
    let stickers = [];

    // Inject UI elements
    const fab = document.createElement('button');
    fab.id = 'gn-fab-toggle';
    fab.type = 'button';
    fab.innerHTML = '✏️ โน้ต / ไฮไลต์';
    fab.title = 'เปิด/ปิดแถบเครื่องมือเขียน ไฮไลต์ และแปะรูป';
    document.body.appendChild(fab);

    const toolbar = document.createElement('div');
    toolbar.id = 'gn-toolbar';
    toolbar.setAttribute('role', 'toolbar');
    toolbar.setAttribute('aria-label', 'GoodNotes Annotation Tools');
    toolbar.innerHTML = `
      <button type="button" class="gn-btn active" data-gn-tool="scroll" title="โหมดเลื่อนอ่านและกดทำข้อสอบ">👆 เลื่อน/กด</button>
      <button type="button" class="gn-btn" data-gn-tool="pen" title="ปากกาเขียนอิสระ">✏️ ปากกา</button>
      <button type="button" class="gn-btn" data-gn-tool="highlighter" title="ปากกาไฮไลต์โปร่งแสง">🖍️ ไฮไลต์</button>
      <button type="button" class="gn-btn" data-gn-tool="eraser" title="ยางลบเส้น">🧹 ยางลบ</button>
      <div class="gn-sep"></div>
      <button type="button" class="gn-swatch active" data-gn-color="#ef4444" style="background:#ef4444" title="สีแดง"></button>
      <button type="button" class="gn-swatch" data-gn-color="#2563eb" style="background:#2563eb" title="สีน้ำเงิน"></button>
      <button type="button" class="gn-swatch" data-gn-color="#16a34a" style="background:#16a34a" title="สีเขียว"></button>
      <button type="button" class="gn-swatch" data-gn-color="#facc15" style="background:#facc15" title="สีเหลืองไฮไลต์"></button>
      <button type="button" class="gn-swatch" data-gn-color="#a855f7" style="background:#a855f7" title="สีม่วง"></button>
      <button type="button" class="gn-swatch" data-gn-color="#0f172a" style="background:#0f172a" title="สีดำ"></button>
      <input id="gn-size" type="range" min="2" max="16" value="4" title="ขนาดหัวปากกา/ไฮไลต์">
      <div class="gn-sep"></div>
      <button type="button" class="gn-btn" id="gn-add-img" title="เลือกรูปภาพ (หรือกด Ctrl+V / ลากรูปมาวางบนหน้าเว็บได้เลย)">🖼️ แปะรูป</button>
      <input id="gn-img-input" type="file" accept="image/*" style="display:none">
      <button type="button" class="gn-btn" id="gn-undo" title="ย้อนกลับ 1 เส้น">↩️ Undo</button>
      <button type="button" class="gn-btn danger" id="gn-clear" title="ล้างเส้นเขียนและรูปทั้งหมดในหน้านี้">🗑️ ล้างหน้านี้</button>
      <span id="gn-status">Ready</span>
    `;
    document.body.appendChild(toolbar);

    const canvas = document.createElement('canvas');
    canvas.id = 'gn-draw-canvas';
    document.body.appendChild(canvas);
    const ctx = canvas.getContext('2d');

    const stickerLayer = document.createElement('div');
    stickerLayer.id = 'gn-sticker-layer';
    document.body.appendChild(stickerLayer);

    const statusEl = document.getElementById('gn-status');
    const imgInput = document.getElementById('gn-img-input');

    function setStatus(msg) {
      if (statusEl) statusEl.textContent = msg;
    }

    fab.addEventListener('click', () => {
      toolbar.classList.toggle('gn-hidden');
    });

    // IndexedDB + localStorage persistence per device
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
          localStorage.setItem('gn_backup_' + PAGE_ID, JSON.stringify(payload));
        } catch (_) {}
        setStatus('Saved ✓');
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
          const raw = localStorage.getItem('gn_backup_' + PAGE_ID);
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

    function getDocSize() {
      const w = Math.max(
        document.documentElement.scrollWidth,
        document.body.scrollWidth,
        window.innerWidth
      );
      const h = Math.max(
        document.documentElement.scrollHeight,
        document.body.scrollHeight,
        window.innerHeight
      );
      return { w, h };
    }

    function resizeCanvas() {
      const { w, h } = getDocSize();
      const dpr = window.devicePixelRatio || 1;
      const scale = Math.min(dpr, Math.sqrt(16000000 / Math.max(1, w * h)));
      const pixelWidth = Math.max(1, Math.round(w * scale));
      const pixelHeight = Math.max(1, Math.round(h * scale));
      const changed = canvas.width !== pixelWidth || canvas.height !== pixelHeight ||
        canvas.style.width !== w + 'px' || canvas.style.height !== h + 'px' ||
        canvasScale !== scale;
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      stickerLayer.style.width = w + 'px';
      stickerLayer.style.height = h + 'px';
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      canvasScale = scale;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      if (changed) redrawAll();
    }

    function drawStroke(s) {
      if (!s.points || s.points.length === 0) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (s.tool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = 'rgba(0,0,0,1)';
        ctx.lineWidth = s.size * 3.8;
      } else if (s.tool === 'highlighter') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.34;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.size * 4.5;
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

    function drawStrokeSegment(s, startIndex) {
      const points = s.points;
      if (!points || points.length === 0) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (s.tool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = 'rgba(0,0,0,1)';
        ctx.lineWidth = s.size * 3.8;
      } else if (s.tool === 'highlighter') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.34;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.size * 4.5;
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1.0;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.size;
      }
      const first = points[Math.min(startIndex, points.length - 1)];
      ctx.beginPath();
      ctx.moveTo(first.x, first.y);
      for (let i = Math.max(startIndex + 1, 1); i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y);
      }
      if (points.length === 1) {
        ctx.lineTo(first.x + 0.1, first.y + 0.1);
      }
      ctx.stroke();
      ctx.restore();
      renderedPointCount = points.length;
    }

    function redrawAll() {
      const { w, h } = getDocSize();
      ctx.clearRect(0, 0, w, h);
      for (const s of strokes) drawStroke(s);
      if (currentStroke) drawStroke(currentStroke);
    }

    function getDocPoint(e) {
      return {
        x: e.pageX,
        y: e.pageY
      };
    }

    canvas.addEventListener('pointerdown', (e) => {
      if (mode === 'scroll') return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      isDrawing = true;
      currentStroke = { tool: mode, color, size: Number(size), points: [getDocPoint(e)] };
      renderedPointCount = 0;
      drawStrokeSegment(currentStroke, 0);
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!isDrawing || !currentStroke) return;
      e.preventDefault();
      currentStroke.points.push(getDocPoint(e));
      if (!strokeFrame) {
        strokeFrame = requestAnimationFrame(() => {
          strokeFrame = 0;
          if (currentStroke && renderedPointCount < currentStroke.points.length) {
            drawStrokeSegment(currentStroke, Math.max(0, renderedPointCount - 1));
          }
        });
      }
    });

    function finishStroke() {
      if (!isDrawing) return;
      isDrawing = false;
      if (currentStroke) {
        if (strokeFrame) {
          cancelAnimationFrame(strokeFrame);
          strokeFrame = 0;
        }
        if (renderedPointCount < currentStroke.points.length) {
          drawStrokeSegment(currentStroke, Math.max(0, renderedPointCount - 1));
        }
        strokes.push(currentStroke);
        currentStroke = null;
        renderedPointCount = 0;
        saveState();
      }
    }
    canvas.addEventListener('pointerup', finishStroke);
    canvas.addEventListener('pointercancel', finishStroke);

    // Image Sticker System (File picker, Ctrl+V paste, Drag & Drop)
    function addImageSticker(dataUrl, x, y) {
      const img = new Image();
      img.onload = () => {
        const maxW = 340;
        const ratio = img.width > maxW ? maxW / img.width : 1;
        const w = Math.max(80, Math.round(img.width * ratio));
        const h = Math.max(60, Math.round(img.height * ratio));
        const posX = x ?? Math.max(24, Math.round((window.innerWidth - w) / 2 + window.scrollX));
        const posY = y ?? Math.round(window.scrollY + 140);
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
        const tempImg = new Image();
        tempImg.onload = () => {
          const maxDim = 1280;
          let w = tempImg.width, h = tempImg.height;
          if (w > maxDim || h > maxDim) {
            if (w > h) { h = Math.round(h * maxDim / w); w = maxDim; }
            else { w = Math.round(w * maxDim / h); h = maxDim; }
          }
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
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
        delBtn.type = 'button';
        delBtn.className = 'gn-sticker-del';
        delBtn.textContent = '×';
        delBtn.title = 'ลบรูปภาพนี้';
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
          const startX = e.clientX;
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

    // Clipboard Paste (Ctrl+V / iPad Paste)
    window.addEventListener('paste', (e) => {
      const items = e.clipboardData?.items || [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          handleImageFile(item.getAsFile());
        }
      }
    });

    // Drag and Drop image onto page
    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('drop', (e) => {
      if (e.dataTransfer?.files?.length) {
        const file = e.dataTransfer.files[0];
        if (file && file.type.startsWith('image/')) {
          e.preventDefault();
          handleImageFile(file, e.pageX, e.pageY);
        }
      }
    });

    function setMode(newMode) {
      mode = newMode;
      toolbar.querySelectorAll('[data-gn-tool]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.gnTool === mode);
      });
      if (mode === 'scroll') {
        canvas.classList.remove('gn-active');
      } else {
        canvas.classList.add('gn-active');
      }
    }

    toolbar.querySelectorAll('[data-gn-tool]').forEach(btn => {
      btn.addEventListener('click', () => setMode(btn.dataset.gnTool));
    });

    toolbar.querySelectorAll('.gn-swatch').forEach(sw => {
      sw.addEventListener('click', () => {
        color = sw.dataset.gnColor;
        toolbar.querySelectorAll('.gn-swatch').forEach(s => s.classList.remove('active'));
        sw.classList.add('active');
        if (mode === 'scroll' || mode === 'eraser') setMode('pen');
      });
    });

    document.getElementById('gn-size').addEventListener('input', (e) => {
      size = e.target.value;
    });

    document.getElementById('gn-undo').addEventListener('click', () => {
      if (strokes.length > 0) {
        strokes.pop();
        redrawAll();
        saveState();
      }
    });

    document.getElementById('gn-clear').addEventListener('click', () => {
      if (confirm('ล้างเส้นเขียนและรูปภาพทั้งหมดในหน้านี้ใช่ไหม? (เฉพาะเครื่องนี้)')) {
        strokes = [];
        stickers = [];
        renderStickers();
        redrawAll();
        saveState();
      }
    });

    document.getElementById('gn-add-img').addEventListener('click', () => imgInput.click());
    imgInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) handleImageFile(file);
      imgInput.value = '';
    });

    document.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('.gn-sticker')) {
        document.querySelectorAll('.gn-sticker').forEach(n => n.classList.remove('selected'));
      }
    });

    // Keep canvas aligned when sections/answers expand or collapse
    let resizeFrame = 0;
    function scheduleCanvasResize() {
      if (resizeFrame) return;
      resizeFrame = requestAnimationFrame(() => {
        resizeFrame = 0;
        resizeCanvas();
      });
    }
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(scheduleCanvasResize);
      ro.observe(document.body);
    }
    window.addEventListener('resize', scheduleCanvasResize);
    setTimeout(scheduleCanvasResize, 400);

    openDB().then(() => loadState());
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initGoodNotes);
  } else {
    initGoodNotes();
  }
})();
