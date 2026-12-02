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

    // Language Toggle (Both / TH / EN)
    window.setLang = function(mode, save = true) {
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

      Object.keys(saved).forEach(k => {
        renderFeedback(parseInt(k, 10), saved[k]);
      });
      updateScoreBoard();
    };

    if (window.QUIZ_DATA) {
      window.renderQuiz();
    }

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
