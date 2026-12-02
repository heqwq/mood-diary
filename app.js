/* 心屿 · 情绪日记与自我关怀 */
(function () {
  'use strict';

  /* ---------- 数据 ---------- */
  const MOODS = [
    { id: 'happy',   label: '开心', emoji: '😄', score: 5.0, color: '#FFAE4D' },
    { id: 'grateful',label: '感激', emoji: '🥰', score: 4.6, color: '#FF8FA6' },
    { id: 'calm',    label: '平静', emoji: '😌', score: 4.0, color: '#45C1AB' },
    { id: 'tired',   label: '疲惫', emoji: '😪', score: 3.0, color: '#9FAFE0' },
    { id: 'anxious', label: '焦虑', emoji: '😰', score: 2.0, color: '#F2A0C4' },
    { id: 'angry',   label: '生气', emoji: '😤', score: 2.0, color: '#FF7B6B' },
    { id: 'down',    label: '低落', emoji: '😔', score: 1.5, color: '#9C8FD8' }
  ];
  const TAGS = ['学业/工作', '人际关系', '家庭', '睡眠', '身体', '金钱', '天气', '自我要求', '社交', '其他'];
  const INTENSITY_LABEL = ['', '轻微', '有点', '中等', '强烈', '很强烈'];
  const ACTIONS = [
    '起身接一杯水，慢慢喝完，感受温度。',
    '走到窗边，看远处 30 秒，什么都不想。',
    '做 10 个深蹲，让身体先动起来。',
    '把手放在胸口，感受 5 次呼吸。',
    '给一个信任的人发条消息，只说「今天有点累」。',
    '整理桌面上的三样东西。',
    '洗把脸，或者用冷水冲一下手腕。',
    '戴上耳机，完整听完一首歌，不看手机。',
    '下楼走 10 分钟，不带目的地。',
    '把此刻的烦恼写在纸上，然后折起来放好。'
  ];
  const SCAN_STEPS = [
    '找个舒服的姿势坐好，双脚踩实地面。',
    '闭上眼睛，先感受头顶的重量。',
    '把注意力移到额头和眉心，让它松开。',
    '感受肩膀，有意识地把它们往下放。',
    '注意胸口起伏，不用改变，只是看着。',
    '把注意力放到腹部，感受呼吸的起伏。',
    '感受双手，指尖的温度和触感。',
    '最后，感受双腿和脚掌与地面的接触。',
    '慢慢睁开眼睛，回到这个房间。'
  ];

  const TIPS = [
    '情绪没有好坏，它只是在告诉你，你需要什么。',
    '记录本身就是一种照顾，不必等到「有进步」才值得写。',
    '如果今天很难，把标准降到「活着就好」，也是一种负责。',
    '你不需要马上好起来，慢一点也可以。',
    '写下触发因素，是为了下次它出现时，你能早一点认出它。',
    '和别人比较的时候，记得你只看到了他们的高光片段。',
    '身体先放松，情绪才跟得上。'
  ];

  const KEY = 'xinyu.entries.v1';
  const NKEY = 'xinyu.notes.v1';

  const MAX_PHOTOS = 12;
  const EXPORT_KEY = 'xinyu.lastExport.v1';
  const ONBOARD_KEY = 'xinyu.onboarded.v1';
  const BACKUP_SNOOZE_KEY = 'xinyu.backupSnooze.v1';

  const state = {
    entries: [],
    notes: [],
    mood: null,
    intensity: 3,
    tags: new Set(),
    photos: [],
    compressing: false,
    editTarget: null,
    photoDBOk: true,
    viewer: null,
    view: 'record'
  };

  /* ---------- 工具 ---------- */
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
  const pad = n => String(n).padStart(2, '0');
  const dayKey = ts => { const d = new Date(ts); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const fmtMD = ts => { const d = new Date(ts); return (d.getMonth() + 1) + '/' + d.getDate(); };
  const fmtFull = ts => { const d = new Date(ts); return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const hexA = (hex, a) => {
    const h = hex.replace('#', '');
    const r = parseInt(h.substr(0, 2), 16), g = parseInt(h.substr(2, 2), 16), b = parseInt(h.substr(4, 2), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  };
  const moodById = id => MOODS.filter(m => m.id === id)[0] || MOODS[2];
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  function load() {
    try { state.entries = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { state.entries = []; }
    try { state.notes = JSON.parse(localStorage.getItem(NKEY) || '[]'); } catch (e) { state.notes = []; }
    if (!Array.isArray(state.entries)) state.entries = [];
    if (!Array.isArray(state.notes)) state.notes = [];
  }
  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state.entries));
      return true;
    } catch (e) {
      toast('本地存储满了，建议导出后清理旧记录');
      return false;
    }
  }
  function persistNotes() { try { localStorage.setItem(NKEY, JSON.stringify(state.notes)); } catch (e) {} }

  /* ---------- 图片库：IndexedDB，容量远大于 localStorage ---------- */
  const PHOTO_DB = 'xinyu-photos';
  let photoDBPromise = null;

  function openPhotoDB() {
    if (photoDBPromise) return photoDBPromise;
    photoDBPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('indexedDB unavailable')); return; }
      let req;
      try { req = indexedDB.open(PHOTO_DB, 1); } catch (e) { reject(e); return; }
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
      req.onblocked = function () { reject(new Error('indexedDB blocked')); };
    });
    photoDBPromise.catch(function () {
      state.photoDBOk = false;
      toast('当前浏览器不支持存图，照片功能已停用，文字记录不受影响');
    });
    return photoDBPromise;
  }

  function photoIds(e) {
    if (e && Array.isArray(e.photoIds)) return e.photoIds.filter(Boolean);
    if (e && e.hasPhoto && !e.photo) return [e.id];
    return [];
  }

  function isSafePhotoData(s) {
    return typeof s === 'string' && s.indexOf('data:image/') === 0 && !/["'<>\s]/.test(s);
  }

  function entryPhotoCount(e) { return photoIds(e).length + (e && e.photo ? 1 : 0); }

  function deletePhoto(id) {
    return photoStore('readwrite').then(function (store) {
      return new Promise(function (resolve, reject) {
        const req = store.delete(id);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function putPhotos(items) {
    return photoStore('readwrite').then(function (store) {
      return new Promise(function (resolve, reject) {
        items.forEach(function (it) { store.put({ id: it.id, data: it.data, ts: it.ts || Date.now() }); });
        store.transaction.oncomplete = function () { resolve(true); };
        store.transaction.onerror = function () { reject(store.transaction.error); };
      });
    });
  }

  function photoStore(mode) {
    return openPhotoDB().then(function (db) {
      return db.transaction('photos', mode).objectStore('photos');
    });
  }

  function savePhoto(id, dataUrl) {
    return photoStore('readwrite').then(function (store) {
      return new Promise(function (resolve, reject) {
        const req = store.put({ id: id, data: dataUrl, ts: Date.now() });
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function getPhoto(id) {
    return photoStore('readonly').then(function (store) {
      return new Promise(function (resolve, reject) {
        const req = store.get(id);
        req.onsuccess = function () { resolve(req.result ? req.result.data : null); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function getAllPhotos() {
    return photoStore('readonly').then(function (store) {
      return new Promise(function (resolve, reject) {
        const req = store.getAll();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function clearPhotos() {
    return photoStore('readwrite').then(function (store) {
      return new Promise(function (resolve) {
        const req = store.clear();
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { resolve(false); };
      });
    });
  }

  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }

  /* ---------- 问候与连续天数 ---------- */
  function greeting() {
    const h = new Date().getHours();
    if (h >= 5 && h < 11) return '早上好';
    if (h >= 11 && h < 13) return '中午好';
    if (h >= 13 && h < 18) return '下午好';
    if (h >= 18 && h < 23) return '晚上好';
    return '夜深了';
  }
  function calcStreak() {
    if (!state.entries.length) return 0;
    const days = {};
    state.entries.forEach(e => { days[dayKey(e.ts)] = true; });
    const d = new Date();
    if (!days[dayKey(d.getTime())]) {
      d.setDate(d.getDate() - 1);
      if (!days[dayKey(d.getTime())]) return 0;
    }
    let n = 0;
    while (days[dayKey(d.getTime())]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function renderStreak() { $('#streakNum').textContent = calcStreak(); }

  /* ---------- 记录页 ---------- */
  function buildMoods() {
    const grid = $('#moodGrid');
    grid.innerHTML = '';
    MOODS.forEach(function (m) {
      const b = document.createElement('button');
      b.className = 'mood';
      b.type = 'button';
      b.dataset.mood = m.id;
      b.setAttribute('aria-pressed', 'false');
      b.style.setProperty('--c', m.color);
      b.style.setProperty('--tint', hexA(m.color, 0.13));
      b.style.setProperty('--ring', hexA(m.color, 0.22));
      b.innerHTML = '<span class="em">' + m.emoji + '</span><span class="lb">' + m.label + '</span>';
      b.addEventListener('click', function () { selectMood(m.id); });
      grid.appendChild(b);
    });
  }

  function buildIntensity() {
    const wrap = $('#intensityDots');
    wrap.innerHTML = '';
    for (let i = 1; i <= 5; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dot' + (i === state.intensity ? ' on' : '');
      b.textContent = i;
      b.setAttribute('aria-label', '强度 ' + i + ' ' + INTENSITY_LABEL[i]);
      b.addEventListener('click', function () {
        state.intensity = i;
        $$('#intensityDots .dot').forEach(function (d, idx) {
          d.classList.toggle('on', idx + 1 === i);
        });
        $('#intensityHint').textContent = INTENSITY_LABEL[i];
      });
      wrap.appendChild(b);
    }
  }

  function buildTags() {
    const wrap = $('#tagChips');
    wrap.innerHTML = '';
    TAGS.forEach(function (t) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = t;
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', function () {
        if (state.tags.has(t)) { state.tags.delete(t); b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); }
        else { state.tags.add(t); b.classList.add('on'); b.setAttribute('aria-pressed', 'true'); }
      });
      wrap.appendChild(b);
    });
  }

  function selectMood(id) {
    state.mood = id;
    $$('#moodGrid .mood').forEach(function (b) {
      const on = b.dataset.mood === id;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $('#intensityBlock').hidden = false;
    $('#tagBlock').hidden = false;
    $('#noteBlock').hidden = false;
    $('#saveBtn').disabled = false;
    $('#intensityHint').textContent = INTENSITY_LABEL[state.intensity];
  }

  function resetForm() {
    state.mood = null;
    state.intensity = 3;
    state.tags = new Set();
    $('#noteInput').value = '';
    $('#noteCount').textContent = '0';
    state.photos = [];
    state.compressing = false;
    $('#photoInput').value = '';
    $('#photoPreview').hidden = true;
    $('#photoPreview').innerHTML = '';
    updatePhotoControls();
    $$('#moodGrid .mood').forEach(function (b) { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); });
    $$('#tagChips .chip').forEach(function (c) { c.classList.remove('on'); c.setAttribute('aria-pressed', 'false'); });
    buildIntensity();
    $('#intensityBlock').hidden = true;
    $('#tagBlock').hidden = true;
    $('#noteBlock').hidden = true;
    $('#saveBtn').disabled = true;
  }

  async function saveEntry() {
    if (!state.mood || state.compressing) return;
    const entry = {
      id: uid(),
      ts: Date.now(),
      mood: state.mood,
      intensity: state.intensity,
      tags: Array.from(state.tags),
      note: $('#noteInput').value.trim(),
      photoIds: []
    };
    if (state.photos.length) {
      if (!state.photoDBOk) {
        toast('当前浏览器不支持存图，已只保存文字');
      } else {
        const items = state.photos.map(function (src) { return { id: uid(), data: src }; });
        try {
          await putPhotos(items);
          entry.photoIds = items.map(function (it) { return it.id; });
        } catch (e) {
          toast('照片保存失败，已只保存文字');
        }
      }
    }
    entry.hasPhoto = entry.photoIds.length > 0;
    state.entries.push(entry);
    persist();
    renderStreak();
    resetForm();
    renderTodayCard();
    toast('已记下，谢谢你愿意看见自己');
    renderTrend();
    renderCareRec();
    renderMe();
  }

  function renderTodayCard() {
    const card = $('#todayCard');
    const today = dayKey(Date.now());
    const list = state.entries.filter(e => dayKey(e.ts) === today).sort((a, b) => b.ts - a.ts);
    if (!list.length) { card.hidden = true; return; }
    const e = list[0];
    const m = moodById(e.mood);
    card.hidden = false;
    const ids = photoIds(e);
    card.innerHTML =
      '<div class="tc-head"><span class="tc-em">' + m.emoji + '</span><div>' +
      '<div class="tc-title">今天已记录 ' + list.length + ' 次</div>' +
      '<div class="tc-mood">' + m.label + ' · ' + INTENSITY_LABEL[e.intensity] + '</div>' +
      '</div></div>' +
      (e.note ? '<p class="tc-note">「' + escapeHtml(e.note) + '」</p>' : '') +
      (e.tags.length ? '<div class="tc-tags">' + e.tags.map(t => '<span class="tc-tag">' + escapeHtml(t) + '</span>').join('') + '</div>' : '') +
      ((ids.length || e.photo) ? '<div class="tc-photos">' +
        ids.map(pid => '<img class="tc-photo" data-photo="' + pid + '" alt="这一天的照片" />').join('') +
        (e.photo ? '<img class="tc-photo" data-legacy="1" src="' + e.photo + '" alt="这一天的照片" />' : '') +
        '</div>' : '') +
      '<div class="tc-actions">' +
      '<button class="ghost small" data-jump="care">去做点什么</button>' +
      '<button class="ghost small" data-jump="again">再记一条</button>' +
      (entryPhotoCount(e) < MAX_PHOTOS ? '<button class="ghost small" data-jump="addphoto">补照片</button>' : '') +
      '<button class="ghost small danger" data-jump="del">删除这条</button>' +
      '</div>';
    $$('img[data-photo]', card).forEach(function (img) {
      getPhoto(img.dataset.photo).then(function (src) {
        if (src) {
          img.src = src;
          img.addEventListener('click', function () {
            openViewer({ kind: 'saved', entryId: e.id, photoId: img.dataset.photo, src: src });
          });
        } else { img.remove(); }
      }).catch(function () { img.remove(); });
    });
    const legacyImg = card.querySelector('img[data-legacy]');
    if (legacyImg) {
      legacyImg.addEventListener('click', function () {
        openViewer({ kind: 'legacy', entryId: e.id, src: legacyImg.src });
      });
    }

    $$('[data-jump]', card).forEach(function (b) {
      b.addEventListener('click', function () {
        const a = b.dataset.jump;
        if (a === 'care') switchView('care');
        else if (a === 'addphoto') { state.editTarget = e.id; $('#editPhotoInput').click(); }
        else if (a === 'del') deleteEntry(e.id);
        else { resetForm(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
      });
    });
  }

  async function deleteEntry(id) {
    if (!confirm('删除这条记录吗？连同它的照片一起删除，不可恢复。')) return;
    const entry = state.entries.filter(function (e) { return e.id === id; })[0];
    state.entries = state.entries.filter(function (e) { return e.id !== id; });
    persist();
    if (entry) {
      for (const pid of photoIds(entry)) { try { await deletePhoto(pid); } catch (err) {} }
    }
    renderAll();
    toast('已删除这条记录');
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  /* ---------- 趋势页 ---------- */
  function last14() {
    const out = [];
    const base = new Date();
    base.setHours(0, 0, 0, 0);
    for (let i = 13; i >= 0; i--) {
      const d = new Date(base.getTime() - i * 86400000);
      const key = dayKey(d.getTime());
      const items = state.entries.filter(e => dayKey(e.ts) === key);
      const score = items.length ? items.reduce((s, e) => s + moodById(e.mood).score, 0) / items.length : null;
      out.push({ key: key, ts: d.getTime(), score: score, count: items.length, mood: items.length ? items[items.length - 1].mood : null });
    }
    return out;
  }

  function renderTrend() {
    const has = state.entries.length > 0;
    $('#trendEmpty').hidden = has;
    ['#chartCard', '#distCard', '#triggerCard', '#photoCard'].forEach(function (sel) { $(sel).hidden = !has; });
    if (!has) { $('#photoDaysWrap').innerHTML = ''; return; }

    const avg = state.entries.reduce((s, e) => s + moodById(e.mood).score, 0) / state.entries.length;
    const days = {};
    state.entries.forEach(e => { days[dayKey(e.ts)] = true; });
    const counts = {};
    state.entries.forEach(e => { counts[e.mood] = (counts[e.mood] || 0) + 1; });
    const topId = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];

    $('#statAvg').textContent = avg.toFixed(1);
    $('#statDays').textContent = Object.keys(days).length;
    $('#statTop').textContent = moodById(topId).label;

    renderChart();
    renderDist(counts);
    renderTriggers();
    renderTrendPhotos();
  }

  function renderChart() {
    const days = last14();
    const W = 330, H = 158, L = 26, R = 8, T = 12, B = 122;
    const n = 13;
    const X = i => L + (i * (W - L - R)) / n;
    const Y = s => T + ((5 - s) / 4) * (B - T);
    const pts = [];
    days.forEach(function (d, i) { if (d.score !== null) pts.push({ i: i, x: X(i), y: Y(d.score), s: d.score, mood: d.mood }); });

    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="最近 14 天情绪变化">';
    svg += '<defs>';
    svg += '<linearGradient id="lineGrad" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#FF9A76"/><stop offset="100%" stop-color="#8E7CF0"/></linearGradient>';
    svg += '<linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#FFB9A4" stop-opacity=".45"/><stop offset="100%" stop-color="#FFB9A4" stop-opacity="0"/></linearGradient>';
    svg += '</defs>';

    [5, 3, 1].forEach(function (s) {
      svg += '<line class="grid" x1="' + L + '" y1="' + Y(s) + '" x2="' + (W - R) + '" y2="' + Y(s) + '"/>';
      svg += '<text class="axis" x="' + (L - 6) + '" y="' + (Y(s) + 3) + '" text-anchor="end">' + s + '</text>';
    });

    [0, 4, 8, 13].forEach(function (i) {
      svg += '<text class="axis" x="' + X(i) + '" y="142" text-anchor="middle">' + fmtMD(days[i].ts) + '</text>';
    });

    if (pts.length === 0) {
      svg += '<line class="empty-line" x1="' + L + '" y1="' + Y(3) + '" x2="' + (W - R) + '" y2="' + Y(3) + '"/>';
      svg += '<text class="axis" x="' + (W / 2) + '" y="' + (Y(3) - 10) + '" text-anchor="middle">最近 14 天还没有记录</text>';
    } else if (pts.length === 1) {
      svg += '<circle class="pt" cx="' + pts[0].x + '" cy="' + pts[0].y + '" r="5" fill="' + moodById(pts[0].mood).color + '"/>';
    } else {
      const line = pts.map(p => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ');
      const area = 'M' + pts[0].x.toFixed(1) + ',' + (B - 4) + ' L' + pts.map(p => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' L') +
        ' L' + pts[pts.length - 1].x.toFixed(1) + ',' + (B - 4) + ' Z';
      svg += '<path class="area" d="' + area + '"/>';
      svg += '<polyline class="line" points="' + line + '"/>';
      pts.forEach(function (p) {
        svg += '<circle class="pt" cx="' + p.x + '" cy="' + p.y + '" r="3.8" fill="' + moodById(p.mood).color + '"/>';
      });
    }
    svg += '</svg>';
    $('#chartWrap').innerHTML = svg;

    const recent = days.filter(d => d.score !== null).length;
    $('#chartHint').textContent = recent ? recent + ' 天有记录' : '';
  }

  function renderDist(counts) {
    const total = state.entries.length;
    const items = MOODS.filter(m => counts[m.id]).sort((a, b) => counts[b.id] - counts[a.id]);
    const bar = items.map(m => '<span style="width:' + (counts[m.id] / total * 100) + '%;background:' + m.color + '"></span>').join('');
    const legend = items.map(m =>
      '<div class="dist-item"><i style="background:' + m.color + '"></i>' + m.label +
      '<b>' + Math.round(counts[m.id] / total * 100) + '%</b></div>'
    ).join('');
    $('#distWrap').innerHTML = '<div class="dist-bar">' + bar + '</div><div class="dist-legend">' + legend + '</div>';
  }

  function renderTriggers() {
    const map = {};
    state.entries.forEach(function (e) {
      e.tags.forEach(function (t) {
        if (!map[t]) map[t] = { n: 0, sum: 0 };
        map[t].n++;
        map[t].sum += moodById(e.mood).score;
      });
    });
    const list = Object.keys(map).map(function (t) {
      return { tag: t, n: map[t].n, avg: map[t].sum / map[t].n };
    }).sort((a, b) => b.n - a.n).slice(0, 6);

    if (!list.length) {
      $('#triggerWrap').innerHTML = '<p class="about muted">记录时选一下触发因素，这里会慢慢显出规律。</p>';
      return;
    }
    const max = list[0].n;
    $('#triggerWrap').innerHTML = list.map(function (it) {
      const color = it.avg >= 4 ? '#45C1AB' : it.avg >= 3 ? '#FFAE4D' : it.avg >= 2 ? '#FF8F6B' : '#9C8FD8';
      return '<div class="trig">' +
        '<div class="trig-top"><span>' + escapeHtml(it.tag) + '</span><span>' + it.n + ' 次 · 平均心情 ' + it.avg.toFixed(1) + '</span></div>' +
        '<div class="trig-track"><div class="trig-fill" style="width:' + (it.n / max * 100) + '%;background:' + color + '"></div></div>' +
        '</div>';
    }).join('');
  }

  function renderTrendPhotos() {
    const wrap = $('#photoDaysWrap');
    const days = last14().slice().reverse();
    let html = '';
    const jobs = [];
    days.forEach(function (d) {
      const items = state.entries.filter(e => dayKey(e.ts) === d.key && entryPhotoCount(e) > 0).sort((a, b) => b.ts - a.ts);
      if (!items.length) return;
      html += '<div class="pd-day"><div class="pd-label">' + fmtMD(d.ts) + '</div><div class="pd-thumbs">';
      items.forEach(function (e) {
        photoIds(e).forEach(function (pid) {
          html += '<img class="pd-thumb" data-photo="' + pid + '" data-entry="' + e.id + '" alt="' + fmtMD(d.ts) + ' 的照片" />';
          jobs.push({ pid: pid, entryId: e.id });
        });
        if (e.photo) html += '<img class="pd-thumb" data-legacy="' + e.id + '" src="' + e.photo + '" alt="' + fmtMD(d.ts) + ' 的照片" />';
      });
      html += '</div></div>';
    });
    if (!html) { $('#photoCard').hidden = true; wrap.innerHTML = ''; return; }
    $('#photoCard').hidden = false;
    wrap.innerHTML = html;
    jobs.forEach(function (job) {
      const img = wrap.querySelector('img[data-photo="' + job.pid + '"]');
      if (!img) return;
      getPhoto(job.pid).then(function (src) {
        if (!src) { img.remove(); return; }
        img.src = src;
        img.addEventListener('click', function () {
          openViewer({ kind: 'saved', entryId: job.entryId, photoId: job.pid, src: src });
        });
      }).catch(function () { img.remove(); });
    });
    $$('img[data-legacy]', wrap).forEach(function (img) {
      img.addEventListener('click', function () {
        openViewer({ kind: 'legacy', entryId: img.dataset.legacy, src: img.src });
      });
    });
  }

  /* ---------- 关怀页 ---------- */
  const CARE_TIPS = {
    anxious: '先做两轮 4-7-8 呼吸，让心跳慢下来，再去想下一步。现在不适合逼自己做决定。',
    angry: '先离开让你上火的现场 10 分钟，走一走。身体把火气代谢掉之后，话会好说很多。',
    down: '先别分析对错，也别急着振作。写一句给自己的话，用对朋友说话的那种语气。',
    tired: '今天早点睡，比任何效率方法都重要。可以放一点声音空间，让脑子先停下来。',
    calm: '把此刻的平静记下来：是什么让你感觉稳？它会成为以后可以回去的锚点。',
    happy: '把让你开心的事写具体一点——谁、在哪、发生了什么。以后翻回来会更暖。',
    grateful: '把这份感激告诉对方，哪怕只发一句话。关系会因此更牢一点。'
  };

  function renderCareRec() {
    const list = state.entries.slice().sort(function (a, b) { return b.ts - a.ts; });
    const lead = $('#careLead');
    const tag = $('#recTag');
    const text = $('#recText');

    if (!list.length) {
      lead.textContent = '这里有几个随时能用的小方法。';
      tag.textContent = '此刻';
      text.textContent = '记录一次心情之后，我会根据你的状态推荐更贴合的方法。';
      return;
    }

    const latest = list[0];
    const m = moodById(latest.mood);

    // 最近 8 条里最常出现的触发因素
    const tagMap = {};
    list.slice(0, 8).forEach(function (e) { e.tags.forEach(function (t) { tagMap[t] = (tagMap[t] || 0) + 1; }); });
    const topTag = Object.keys(tagMap).sort(function (a, b) { return tagMap[b] - tagMap[a]; })[0];

    tag.textContent = '最近一次 · ' + m.label;
    lead.textContent = m.score >= 4 ? '把好的部分也记录下来。' : '今天不必表现得很好。';

    let msg = CARE_TIPS[latest.mood] || '先做两轮呼吸，把自己从思绪里捞出来。';
    if (topTag) msg += '另外，「' + topTag + '」在最近的记录里出现得最多，它可能值得你多留意一点。';
    text.textContent = msg;
  }

  /* ---------- 呼吸 / 身体扫描 ---------- */
  var practice = { mode: null, running: false, timer: null, phase: 0, cycle: 0, left: 0, step: 0 };

  var PHASES = [
    { name: '吸气', dur: 4, scale: 1.0 },
    { name: '屏住', dur: 7, scale: 1.0 },
    { name: '呼气', dur: 8, scale: 0.72 }
  ];

  function openPractice(mode) {
    practice.mode = mode;
    practice.phase = 0;
    practice.cycle = 0;
    practice.step = 0;
    practice.left = 0;
    practice.running = false;
    var orb = $('#breathOrb');
    orb.style.transitionDuration = '0s';
    orb.style.transform = 'scale(.72)';
    $('#practiceKicker').textContent = mode === 'breath' ? '4-7-8 呼吸' : '身体扫描';
    $('#practicePhase').textContent = mode === 'breath' ? '准备好了就开始' : SCAN_STEPS[0];
    $('#practiceSub').textContent = mode === 'breath' ? '跟着圆圈的节奏呼吸' : '把注意力放在那里，不用改变什么';
    $('#orbText').textContent = mode === 'breath' ? '准备' : '3:00';
    $('#cycleCount').textContent = mode === 'breath' ? '第 0 轮' : '第 1 / 9 步';
    $('#practiceBtn').textContent = '开始';
    $('#practice').hidden = false;
  }

  function closePractice() {
    stopPractice();
    $('#practice').hidden = true;
    var orb = $('#breathOrb');
    orb.style.transitionDuration = '0s';
    orb.style.transform = 'scale(.72)';
  }

  function stopPractice() {
    practice.running = false;
    clearInterval(practice.timer);
    practice.timer = null;
  }

  function startPractice() {
    var orb = $('#breathOrb');
    practice.running = true;
    $('#practiceBtn').textContent = '停止';
    if (practice.mode === 'breath') {
      practice.phase = 0;
      practice.cycle = 1;
      applyBreathPhase();
    } else {
      practice.step = 0;
      practice.left = 20;
      orb.style.transitionDuration = '0s';
      orb.style.transform = 'scale(.92)';
      $('#practicePhase').textContent = SCAN_STEPS[0];
      $('#orbText').textContent = '20';
      $('#cycleCount').textContent = '第 1 / 9 步';
    }
    clearInterval(practice.timer);
    practice.timer = setInterval(tickPractice, 1000);
  }

  function applyBreathPhase() {
    var p = PHASES[practice.phase];
    var orb = $('#breathOrb');
    practice.left = p.dur;
    orb.style.transitionDuration = p.dur + 's';
    orb.style.transform = 'scale(' + p.scale + ')';
    $('#practicePhase').textContent = p.name;
    $('#practiceSub').textContent = p.name === '屏住' ? '保持放松，不用用力' : '用鼻子吸气，用嘴呼气';
    $('#orbText').textContent = p.dur;
    $('#cycleCount').textContent = '第 ' + practice.cycle + ' 轮';
  }

  function tickPractice() {
    if (!practice.running) return;
    if (practice.mode === 'breath') {
      practice.left--;
      $('#orbText').textContent = Math.max(practice.left, 1);
      if (practice.left <= 0) {
        practice.phase = (practice.phase + 1) % PHASES.length;
        if (practice.phase === 0) {
          practice.cycle++;
          if (practice.cycle > 6) { stopPractice(); $('#practicePhase').textContent = '完成 6 轮，做得很好'; $('#practiceSub').textContent = '慢慢回到日常节奏'; $('#orbText').textContent = '✓'; $('#practiceBtn').textContent = '再来一次'; return; }
        }
        applyBreathPhase();
      }
    } else {
      practice.left--;
      $('#orbText').textContent = Math.max(practice.left, 1);
      if (practice.left <= 0) {
        practice.step++;
        if (practice.step >= SCAN_STEPS.length) {
          stopPractice();
          $('#practicePhase').textContent = '扫描结束';
          $('#practiceSub').textContent = '回到当下，慢慢睁开眼睛';
          $('#orbText').textContent = '✓';
          $('#practiceBtn').textContent = '再来一次';
          return;
        }
        practice.left = 20;
        $('#orbText').textContent = 20;
        $('#practicePhase').textContent = SCAN_STEPS[practice.step];
        $('#cycleCount').textContent = '第 ' + (practice.step + 1) + ' / ' + SCAN_STEPS.length + ' 步';
      }
    }
  }

  /* ---------- 声音空间 ---------- */
  var sound = { ctx: null, master: null, nodes: [], playing: false, vol: 0.45 };

  function playSound() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { toast('这个浏览器不支持声音合成'); return; }
      sound.ctx = new AC();
      var ctx = sound.ctx;
      var master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      sound.master = master;

      // 柔和和声
      [174.61, 220.0, 261.63, 329.63].forEach(function (f, i) {
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = f;
        g.gain.value = 0.05 - i * 0.008;
        var lfo = ctx.createOscillator();
        var lg = ctx.createGain();
        lfo.frequency.value = 0.06 + i * 0.017;
        lg.gain.value = 0.02;
        lfo.connect(lg); lg.connect(g.gain);
        osc.connect(g); g.connect(master);
        osc.start(); lfo.start();
        sound.nodes.push(osc, lfo);
      });

      // 雨声：白噪声 + 带通
      var len = ctx.sampleRate * 2;
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.5;
      var noise = ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400;
      bp.Q.value = 0.6;
      var ng = ctx.createGain();
      ng.gain.value = 0.16;
      noise.connect(bp); bp.connect(ng); ng.connect(master);
      noise.start();
      sound.nodes.push(noise);

      master.gain.setTargetAtTime(sound.vol, ctx.currentTime, 0.8);
      if (ctx.state === 'suspended') ctx.resume();
      sound.playing = true;
      $('#soundBtn').textContent = '暂停';
      toast('戴上耳机会更好');
    } catch (e) {
      toast('声音启动失败，换个浏览器试试');
    }
  }

  function stopSound() {
    if (!sound.ctx) return;
    try {
      var ctx = sound.ctx;
      sound.master.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
      var nodes = sound.nodes;
      sound.nodes = [];
      sound.playing = false;
      $('#soundBtn').textContent = '播放';
      setTimeout(function () {
        nodes.forEach(function (n) { try { n.stop(); } catch (e) {} });
        try { ctx.close(); } catch (e) {}
        sound.ctx = null;
        sound.master = null;
      }, 700);
    } catch (e) {}
  }

  /* ---------- 便签 ---------- */
  function renderNotes() {
    var wrap = $('#noteList');
    if (!state.notes.length) { wrap.innerHTML = ''; return; }
    wrap.innerHTML = state.notes.slice().reverse().map(function (n) {
      return '<div class="note-item"><span>' + escapeHtml(n.text) + '</span>' +
        '<button data-del="' + n.id + '" aria-label="删除">删除</button></div>';
    }).join('');
    $$('[data-del]', wrap).forEach(function (b) {
      b.addEventListener('click', function () {
        state.notes = state.notes.filter(function (n) { return n.id !== b.dataset.del; });
        persistNotes();
        renderNotes();
        toast('已删除');
      });
    });
  }

  /* ---------- 我的 ---------- */
  function renderMe() {
    var total = state.entries.length;
    var days = {};
    var photoCount = 0;
    state.entries.forEach(function (e) { days[dayKey(e.ts)] = true; photoCount += entryPhotoCount(e); });
    $('#meTotal').textContent = total + ' 条';
    $('#meDays').textContent = Object.keys(days).length + ' 天';
    $('#mePhotos').textContent = photoCount + ' 张';
    if (total) {
      var first = state.entries.slice().sort(function (a, b) { return a.ts - b.ts; })[0];
      $('#meFirst').textContent = fmtFull(first.ts);
    } else {
      $('#meFirst').textContent = '—';
    }
    renderExportReminder();
    renderStorage();
  }

  function formatBytes(n) {
    if (!isFinite(n) || n <= 0) return '—';
    var mb = n / 1048576;
    return mb >= 1024 ? (mb / 1024).toFixed(1) + ' GB' : Math.round(mb) + ' MB';
  }

  function renderStorage() {
    var el = $('#meStorage');
    var row = $('#persistRow');
    if (!el) return;
    if (!navigator.storage || !navigator.storage.estimate) {
      el.textContent = '当前浏览器不支持显示';
      return;
    }
    navigator.storage.estimate().then(function (est) {
      el.textContent = '已用 ' + formatBytes(est.usage) + ' / 可用 ' + formatBytes(est.quota);
    }).catch(function () { el.textContent = '读取失败'; });

    if (navigator.storage.persisted && row) {
      navigator.storage.persisted().then(function (ok) {
        row.hidden = !!ok;
        var btn = $('#persistBtn');
        if (btn && !btn.dataset.bound) {
          btn.dataset.bound = '1';
          btn.addEventListener('click', function () {
            navigator.storage.persist().then(function (granted) {
              toast(granted ? '已申请，浏览器会尽量保留数据' : '浏览器没同意，记得定期导出备份');
              renderStorage();
            }).catch(function () { toast('申请失败，记得定期导出备份'); });
          });
        }
      }).catch(function () {});
    }
  }

  function renderExportReminder() {
    var el = $('#exportReminder');
    if (!state.entries.length) { el.hidden = true; return; }
    var last = 0;
    try { last = Number(localStorage.getItem(EXPORT_KEY)) || 0; } catch (e) {}
    if (!last) {
      el.textContent = '还没有导出过备份。换设备或清理浏览器前，记得先「导出 JSON」。';
      el.hidden = false;
      return;
    }
    var days = Math.floor((Date.now() - last) / 86400000);
    if (days >= 30) {
      el.textContent = '已经 ' + days + ' 天没有导出备份了。浏览器存储可能被系统清理（尤其 iOS Safari），建议现在导出一份。';
      el.hidden = false;
    } else {
      el.hidden = true;
    }
  }

  async function exportData() {
    let photos = [];
    let photoWarn = false;
    try {
      photos = await getAllPhotos();
    } catch (e) {
      photos = [];
      photoWarn = state.entries.some(function (e) { return entryPhotoCount(e) > 0; });
    }
    var payload = {
      app: 'xinyu',
      exportedAt: new Date().toISOString(),
      entries: state.entries,
      notes: state.notes,
      photos: photos
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var fileName = 'xinyu-' + dayKey(Date.now()) + '.json';
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    try { localStorage.setItem(EXPORT_KEY, String(Date.now())); } catch (e) {}
    renderExportReminder();
    renderBackupTip();
    var btn = $('#exportBtn');
    if (btn) {
      var oldText = btn.textContent;
      btn.textContent = '已备份 ✓';
      btn.disabled = true;
      setTimeout(function () { btn.textContent = oldText; btn.disabled = false; }, 2200);
    }
    var photoCount = state.entries.reduce(function (sum, e) { return sum + entryPhotoCount(e); }, 0);
    toast(photoWarn
      ? '已导出，但照片读取失败，本次不含照片'
      : '已导出 ' + state.entries.length + ' 条记录、' + photoCount + ' 张照片：' + fileName);
  }

  function readFileText(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('read failed')); };
      reader.onload = function () { resolve(reader.result); };
      reader.readAsText(file);
    });
  }

  async function importData(file) {
    if (file && file.size > 50 * 1024 * 1024) {
      toast('文件超过 50MB，导入可能卡死，请先精简备份');
      return;
    }
    let data;
    try {
      data = JSON.parse(await readFileText(file));
    } catch (e) {
      toast('文件读不了，请选择心屿导出的 JSON 文件');
      return;
    }
    if (!data || data.app !== 'xinyu' || !Array.isArray(data.entries)) {
      toast('文件格式不对，请选择心屿导出的 JSON');
      return;
    }
    const safeId = function (v) { return typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v); };
    const known = {};
    state.entries.forEach(function (e) { known[e.id] = true; });
    let added = 0, skipped = 0;
    data.entries.forEach(function (raw) {
      if (!raw || typeof raw !== 'object') return;
      const id = safeId(raw.id) ? raw.id : uid();
      if (known[id]) { skipped++; return; }
      const ts = Number(raw.ts);
      if (!isFinite(ts) || ts <= 0 || !MOODS.some(function (m) { return m.id === raw.mood; })) return;
      const entry = {
        id: id,
        ts: ts,
        mood: raw.mood,
        intensity: Math.min(5, Math.max(1, Math.round(Number(raw.intensity) || 3))),
        tags: Array.isArray(raw.tags) ? raw.tags.filter(function (t) { return typeof t === 'string'; }).slice(0, 10) : [],
        note: typeof raw.note === 'string' ? raw.note.slice(0, 200) : '',
        photoIds: Array.isArray(raw.photoIds) ? raw.photoIds.filter(safeId).slice(0, MAX_PHOTOS) : []
      };
      if (isSafePhotoData(raw.photo)) entry.photo = raw.photo;
      entry.hasPhoto = entry.photoIds.length > 0 || !!entry.photo;
      state.entries.push(entry);
      known[id] = true;
      added++;
    });
    state.entries.sort(function (a, b) { return a.ts - b.ts; });
    if (Array.isArray(data.notes)) {
      const noteKnown = {};
      state.notes.forEach(function (n) { noteKnown[n.id] = true; });
      data.notes.forEach(function (n) {
        if (!n || typeof n.text !== 'string' || !n.text.trim()) return;
        const id = safeId(n.id) ? n.id : uid();
        if (noteKnown[id]) return;
        state.notes.push({ id: id, ts: Number(n.ts) || Date.now(), text: n.text.slice(0, 60) });
        noteKnown[id] = true;
      });
    }
    let photoAdded = 0, photoFail = 0;
    const filePhotos = {};
    if (Array.isArray(data.photos)) {
      data.photos.forEach(function (p) {
        if (p && safeId(p.id) && isSafePhotoData(p.data)) filePhotos[p.id] = p;
      });
    }
    const wanted = {};
    state.entries.forEach(function (e) { photoIds(e).forEach(function (pid) { if (filePhotos[pid]) wanted[pid] = true; }); });
    const items = Object.keys(wanted).map(function (pid) { return { id: pid, data: filePhotos[pid].data, ts: filePhotos[pid].ts }; });
    if (items.length) {
      if (!state.photoDBOk) {
        photoFail = items.length;
      } else {
        for (let i = 0; i < items.length; i += 20) {
          try { await putPhotos(items.slice(i, i + 20)); photoAdded += Math.min(20, items.length - i); }
          catch (e) { photoFail += Math.min(20, items.length - i); }
        }
      }
    }
    persist();
    persistNotes();
    renderAll();
    let msg = '导入完成：新增 ' + added + ' 条记录';
    if (skipped) msg += '，跳过 ' + skipped + ' 条已有记录';
    if (photoAdded) msg += '，恢复 ' + photoAdded + ' 张照片';
    if (photoFail) msg += '（' + photoFail + ' 张照片写入失败）';
    toast(msg);
  }

  async function clearAll() {
    if (!confirm('确定清空全部记录和便签吗？此操作不可恢复。')) return;
    state.entries = [];
    state.notes = [];
    persist(); persistNotes();
    try { await clearPhotos(); } catch (e) {}
    renderAll();
    toast('已清空');
  }

  /* ---------- 示例数据 ---------- */
  function loadDemo() {
    var samples = [
      { d: 12, h: 21, mood: 'tired',  intensity: 4, tags: ['学业/工作', '睡眠'], note: '赶完课程作业，脑子是木的。' },
      { d: 11, h: 9,  mood: 'anxious', intensity: 4, tags: ['学业/工作', '自我要求'], note: '一想到汇报就心跳加快，怕自己讲不好。' },
      { d: 10, h: 19, mood: 'calm',   intensity: 3, tags: ['社交'], note: '和朋友吃了顿饭，聊完轻松很多。' },
      { d: 8,  h: 22, mood: 'down',   intensity: 4, tags: ['人际关系', '自我要求'], note: '被否定了，一直在想是不是自己的问题。' },
      { d: 7,  h: 8,  mood: 'anxious', intensity: 3, tags: ['学业/工作'], note: '早上醒来第一件事就是看消息。' },
      { d: 5,  h: 20, mood: 'grateful', intensity: 4, tags: ['社交'], note: '室友帮我带了晚饭，心里很暖。' },
      { d: 4,  h: 23, mood: 'tired',  intensity: 3, tags: ['睡眠'], note: '熬夜刷手机，越刷越清醒。' },
      { d: 2,  h: 18, mood: 'happy',  intensity: 4, tags: ['学业/工作'], note: '把拖了很久的事情做完了，很有成就感。' },
      { d: 1,  h: 21, mood: 'calm',   intensity: 3, tags: ['家庭'], note: '和家里通了电话，说了说近况。' }
    ];
    samples.forEach(function (s) {
      var t = new Date();
      t.setDate(t.getDate() - s.d);
      t.setHours(s.h, Math.floor(Math.random() * 50), 0, 0);
      state.entries.push({
        id: uid(), ts: t.getTime(), mood: s.mood, intensity: s.intensity, tags: s.tags.slice(), note: s.note
      });
    });
    persist();
    renderAll();
    switchView('trend');
    toast('示例数据已载入，可随时清空');
  }

  /* ---------- 导航 ---------- */
  function switchView(name) {
    state.view = name;
    $$('.view').forEach(function (v) { v.classList.toggle('is-active', v.id === 'view-' + name); });
    $$('.tab').forEach(function (t) {
      var on = t.dataset.view === name;
      t.classList.toggle('is-active', on);
      if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (name === 'trend') renderTrend();
    if (name === 'care') renderCareRec();
    if (name === 'me') renderMe();
  }

  /* ---------- 初始化 ---------- */
  function renderAll() {
    renderStreak();
    renderTodayCard();
    renderTrend();
    renderCareRec();
    renderNotes();
    renderMe();
  }

  /* ---------- 图片：压缩后存本地 ---------- */
  function compressImage(file, maxSide, quality) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onerror = function () { reject(new Error('read failed')); };
      reader.onload = function () {
        const img = new Image();
        img.onerror = function () { reject(new Error('decode failed')); };
        img.onload = function () {
          try {
            let src = img, w = img.width, h = img.height;
            if (!w || !h) { reject(new Error('bad image')); return; }
            // 超大图先分阶降采样，避免一次性大缩放卡顿
            while (Math.max(w, h) > maxSide * 2) {
              const c = document.createElement('canvas');
              c.width = Math.max(1, Math.round(w / 2));
              c.height = Math.max(1, Math.round(h / 2));
              c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
              src = c; w = c.width; h = c.height;
            }
            const scale = Math.min(1, maxSide / Math.max(w, h));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(w * scale));
            canvas.height = Math.max(1, Math.round(h * scale));
            canvas.getContext('2d').drawImage(src, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', quality));
          } catch (e) { reject(e); }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function compressWithFallback(file) {
    // 张数越多，压得越狠：前 4 张保留 2K，后面逐步降，避免一条记录把存储吃光
    const index = state.photos.length;
    const side = index < 4 ? 2560 : index < 8 ? 1920 : 1600;
    const quality = index < 4 ? 0.82 : index < 8 ? 0.75 : 0.68;
    try {
      return await compressImage(file, side, quality);
    } catch (e) {
      // 大图解码失败或内存吃紧时，退回 1600 再试一次
      return await compressImage(file, 1600, 0.7);
    }
  }

  function updatePhotoControls() {
    const full = state.photos.length >= MAX_PHOTOS;
    $('#photoInput').disabled = full || state.compressing;
    $('#photoHint').textContent = state.compressing ? '正在压缩照片…'
      : full ? '已达 ' + MAX_PHOTOS + ' 张上限'
      : state.photos.length ? '已选 ' + state.photos.length + '/' + MAX_PHOTOS + ' 张' + (state.photos.length > 6 ? '（建议 6 张以内，导出文件会很大）' : '，只存本机')
      : '最多 ' + MAX_PHOTOS + ' 张，自动压缩，只存本机';
    $('#saveBtn').disabled = !state.mood || state.compressing;
  }

  function renderPhotoPreview() {
    const wrap = $('#photoPreview');
    if (!state.photos.length) { wrap.hidden = true; wrap.innerHTML = ''; return; }
    wrap.hidden = false;
    wrap.innerHTML = state.photos.map(function (src, i) {
      return '<div class="photo-item"><img src="' + src + '" alt="预览照片 ' + (i + 1) + '" />' +
        '<button type="button" class="photo-del" data-i="' + i + '" aria-label="删除这张照片">×</button></div>';
    }).join('');
    $$('.photo-del', wrap).forEach(function (b) {
      b.addEventListener('click', function () {
        state.photos.splice(Number(b.dataset.i), 1);
        $('#photoInput').value = '';
        renderPhotoPreview();
        updatePhotoControls();
      });
    });
    $$('img', wrap).forEach(function (img) {
      img.addEventListener('click', function () {
        openViewer({ kind: 'draft', src: img.src });
      });
    });
  }

  async function handlePhotoFiles(files) {
    if (!state.photoDBOk) { toast('当前浏览器不支持存图，文字记录不受影响'); return; }
    const room = MAX_PHOTOS - state.photos.length;
    if (room <= 0) { toast('最多 ' + MAX_PHOTOS + ' 张照片'); return; }
    const list = Array.prototype.slice.call(files).filter(function (f) { return /^image\//.test(f.type); }).slice(0, room);
    if (!list.length) { toast('请选择图片文件'); return; }
    if (files.length > room) toast('最多 ' + MAX_PHOTOS + ' 张，超出的已忽略');
    state.compressing = true;
    updatePhotoControls();
    let fail = 0;
    for (const file of list) {
      try {
        state.photos.push(await compressWithFallback(file));
      } catch (e) { fail++; }
    }
    state.compressing = false;
    $('#photoInput').value = '';
    renderPhotoPreview();
    updatePhotoControls();
    if (fail) toast(fail + ' 张图片处理失败，换一张试试');
  }

  async function addPhotoToEntry(entryId, file) {
    const entry = state.entries.filter(function (e) { return e.id === entryId; })[0];
    if (!entry) return;
    if (!state.photoDBOk) { toast('当前浏览器不支持存图'); return; }
    if (entryPhotoCount(entry) >= MAX_PHOTOS) { toast('这条记录已有 ' + MAX_PHOTOS + ' 张照片'); return; }
    toast('正在压缩照片…');
    let src;
    try { src = await compressWithFallback(file); } catch (e) { toast('图片处理失败，换一张试试'); return; }
    const pid = uid();
    try { await savePhoto(pid, src); } catch (e) { toast('照片保存失败，存储空间可能不足'); return; }
    if (!Array.isArray(entry.photoIds)) entry.photoIds = photoIds(entry);
    entry.photoIds.push(pid);
    entry.hasPhoto = true;
    persist();
    renderTodayCard();
    renderTrend();
    renderMe();
    toast('照片已补上');
  }

  /* ---------- 照片放大 ---------- */
  function openViewer(info) {
    state.viewer = info;
    $('#pvImg').src = info.src;
    $('#photoViewer').hidden = false;
  }

  function closeViewer() {
    state.viewer = null;
    $('#photoViewer').hidden = true;
    $('#pvImg').removeAttribute('src');
  }

  async function deleteViewerPhoto() {
    const v = state.viewer;
    if (!v) return;
    if (v.kind === 'draft') {
      const idx = state.photos.indexOf(v.src);
      if (idx >= 0) state.photos.splice(idx, 1);
      $('#photoInput').value = '';
      renderPhotoPreview();
      updatePhotoControls();
      closeViewer();
      toast('已移除这张照片');
      return;
    }
    if (!confirm('删除这张照片吗？不可恢复。')) return;
    const entry = state.entries.filter(function (e) { return e.id === v.entryId; })[0];
    if (entry) {
      if (v.kind === 'legacy') {
        delete entry.photo;
      } else {
        entry.photoIds = photoIds(entry).filter(function (p) { return p !== v.photoId; });
        try { await deletePhoto(v.photoId); } catch (e) {}
      }
      entry.hasPhoto = entryPhotoCount(entry) > 0;
      persist();
    }
    closeViewer();
    renderTodayCard();
    renderTrend();
    renderMe();
    toast('照片已删除');
  }

  /* ---------- 微信浏览器提示 ---------- */
  /* ---------- 首次引导 ---------- */
  function setupOnboard() {
    let done = false;
    try { done = localStorage.getItem(ONBOARD_KEY) === '1'; } catch (e) {}
    const mask = $('#onboard');
    if (!mask) return;
    if (done) { mask.hidden = true; return; }
    mask.hidden = false;

    const finish = function (flag) {
      mask.hidden = true;
      try { localStorage.setItem(ONBOARD_KEY, '1'); } catch (e) {}
    };
    $('#onboardStart').addEventListener('click', function () { finish(); });
    $('#onboardDemo').addEventListener('click', function () { finish(); loadDemo(); });
  }

  /* ---------- 备份提醒 ---------- */
  function renderBackupTip() {
    const tip = $('#backupTip');
    if (!tip) return;
    if (state.entries.length < 10) { tip.hidden = true; return; }

    let lastExport = 0;
    try { lastExport = Number(localStorage.getItem(EXPORT_KEY)) || 0; } catch (e) {}
    let snooze = 0;
    try { snooze = Number(localStorage.getItem(BACKUP_SNOOZE_KEY)) || 0; } catch (e) {}

    const now = Date.now();
    const stale = !lastExport || now - lastExport > 30 * 86400000;
    if (!stale || now - snooze < 7 * 86400000) { tip.hidden = true; return; }

    $('#backupTipText').textContent = '已记录 ' + state.entries.length + ' 条' +
      (lastExport ? '，上次导出是 ' + Math.floor((now - lastExport) / 86400000) + ' 天前' : '，还没导出过备份') +
      '。清浏览器数据会全丢，建议导一份。';
    tip.hidden = false;
  }

  function bindBackupTip() {
    const tip = $('#backupTip');
    if (!tip) return;
    $('#backupGo').addEventListener('click', function () {
      switchView('me');
      const btn = $('#exportBtn');
      if (btn) btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    $('#backupLater').addEventListener('click', function () {
      try { localStorage.setItem(BACKUP_SNOOZE_KEY, String(Date.now())); } catch (e) {}
      tip.hidden = true;
      toast('好，7 天后再提醒你。这 7 天里记下的，都会在。');
    });
  }

  /* ---------- 导入/导出位置提示 ---------- */
  function setupImportHint() {
    const ua = navigator.userAgent;
    let where = '浏览器默认下载文件夹';
    if (/iPhone|iPad|iPod/i.test(ua)) where = '「文件」App → 浏览 → 下载项';
    else if (/Android/i.test(ua)) where = '「文件管理」→ 下载';
    $('#importHint').textContent =
      '导出后文件名是 xinyu-日期.json，位置：' + where + '；导入时到同一个地方找这个文件。';
  }

  function setupWxNote() {
    if (!/MicroMessenger/i.test(navigator.userAgent)) return;
    let dismissed = false;
    try { dismissed = localStorage.getItem('xinyu.wxNoteDismissed') === '1'; } catch (e) {}
    if (dismissed) return;
    $('#wxNote').hidden = false;
    var copyBtn = $('#wxCopy');
    if (copyBtn) copyBtn.addEventListener('click', function () {
      var url = location.href;
      var done = function () { toast('链接已复制，去浏览器粘贴打开'); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done).catch(function () { window.prompt('复制这个链接：', url); });
      } else {
        window.prompt('复制这个链接：', url);
      }
    });
    $('#wxNoteClose').addEventListener('click', function () {
      $('#wxNote').hidden = true;
      try { localStorage.setItem('xinyu.wxNoteDismissed', '1'); } catch (e) {}
    });
  }

  function bind() {
    $('#saveBtn').addEventListener('click', saveEntry);
    $('#photoInput').addEventListener('change', function () {
      const files = this.files;
      if (files && files.length) handlePhotoFiles(files);
    });
    $('#editPhotoInput').addEventListener('change', function () {
      const file = this.files && this.files[0];
      const target = state.editTarget;
      state.editTarget = null;
      this.value = '';
      if (!file || !target) return;
      if (!/^image\//.test(file.type)) { toast('请选择图片文件'); return; }
      addPhotoToEntry(target, file);
    });
    $('#noteInput').addEventListener('input', function () { $('#noteCount').textContent = this.value.length; });
    $$('.tab').forEach(function (t) { t.addEventListener('click', function () { switchView(t.dataset.view); }); });

    $('#emptyGoRecord').addEventListener('click', function () { switchView('record'); });
    $('#loadDemo').addEventListener('click', loadDemo);

    $$('[data-action]').forEach(function (b) {
      b.addEventListener('click', function () {
        var a = b.dataset.action;
        if (a === 'breath' || a === 'scan') openPractice(a);
        if (a === 'sound') { if (sound.playing) stopSound(); else playSound(); }
        if (a === 'action') {
          var next = ACTIONS[Math.floor(Math.random() * ACTIONS.length)];
          $('#actionText').textContent = next;
        }
      });
    });

    $('#soundVol').addEventListener('input', function () {
      sound.vol = this.value / 100;
      if (sound.master) sound.master.gain.setTargetAtTime(sound.vol, sound.ctx.currentTime, 0.15);
    });

    $('#practiceBtn').addEventListener('click', function () {
      if (practice.running) { stopPractice(); $('#practiceBtn').textContent = '继续'; $('#practicePhase').textContent = '已暂停'; return; }
      if (practice.mode === 'breath' && practice.cycle > 6) { practice.cycle = 0; practice.phase = 0; }
      if (practice.mode === 'scan' && practice.step >= SCAN_STEPS.length) { practice.step = 0; }
      startPractice();
    });
    $('#practiceClose').addEventListener('click', closePractice);
    $('#practice').addEventListener('click', function (e) { if (e.target === this) closePractice(); });

    $('#saveNote').addEventListener('click', function () {
      var v = $('#selfNote').value.trim();
      if (!v) { toast('先写一句吧'); return; }
      state.notes.push({ id: uid(), ts: Date.now(), text: v });
      persistNotes();
      $('#selfNote').value = '';
      renderNotes();
      toast('已保存，难过的时候回来看看');
    });

    $('#exportBtn').addEventListener('click', exportData);
    $('#importBtn').addEventListener('click', function () { $('#importInput').click(); });
    $('#importInput').addEventListener('change', function () {
      const file = this.files && this.files[0];
      this.value = '';
      if (file) importData(file);
    });
    $('#clearBtn').addEventListener('click', clearAll);

    $('#pvClose').addEventListener('click', closeViewer);
    $('#pvDelete').addEventListener('click', deleteViewerPhoto);
    $('#photoViewer').addEventListener('click', function (e) { if (e.target === this) closeViewer(); });
  }

  function init() {
    load();
    $('#greetLine').textContent = greeting();
    $('#tipText').textContent = TIPS[new Date().getDate() % TIPS.length];
    buildMoods();
    buildIntensity();
    buildTags();
    bind();
    setupWxNote();
    setupImportHint();
    setupOnboard();
    bindBackupTip();
    renderBackupTip();
    renderAll();
    $('#orbText').textContent = '准备';
    openPhotoDB().catch(function () {});
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
