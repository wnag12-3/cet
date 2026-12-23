/*!
 * cet-free · AI 增强模块（第一阶段：Key 存本地）
 *
 * 设计要点：
 *   1. Key 只存用户自己的 localStorage，绝不上传
 *   2. 没有 Key / 请求失败 / 超时 → 一律降级，页面功能不受影响
 *   3. 预留代理地址配置项，以后换成自建 Worker 只改一个字段，代码不用动
 *   4. 同词同文 / 同句只请求一次，命中内存 + localStorage 缓存
 *
 * 对外接口 window.CETAI
 */
(function (root) {
  'use strict';

  var K_CFG = 'cet_ai_cfg';
  var K_CACHE = 'cet_ai_cache';

  var DEFAULTS = {
    enabled: false,
    endpoint: 'https://maas.qianwenai.com/compatible-mode/v1',
    apiKey: '',
    model: 'qwen-turbo',
    // 以后部署了代理，把 endpoint 换成 https://your-worker.workers.dev/api/ai，
    // 并把 useProxy 设为 true（此时不发送 Authorization 头，由服务端注入）
    useProxy: false,
    timeout: 20000
  };

  var cfg = loadCfg();
  var cache = loadCache();

  /* ---------------------------------------------------------------- *
   * 配置
   * ---------------------------------------------------------------- */
  function loadCfg() {
    var out = {};
    for (var k in DEFAULTS) if (Object.prototype.hasOwnProperty.call(DEFAULTS, k)) out[k] = DEFAULTS[k];
    try {
      var raw = localStorage.getItem(K_CFG);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          Object.keys(out).forEach(function (key) {
            if (o[key] !== undefined && o[key] !== null) out[key] = o[key];
          });
        }
      }
    } catch (e) { /* 配置损坏时用默认值 */ }
    out.enabled = !!out.enabled;
    out.useProxy = !!out.useProxy;
    if (typeof out.timeout !== 'number' || out.timeout < 3000) out.timeout = DEFAULTS.timeout;
    return out;
  }

  function saveCfg(patch) {
    if (patch && typeof patch === 'object') {
      Object.keys(patch).forEach(function (k) {
        if (DEFAULTS[k] !== undefined || k in cfg) cfg[k] = patch[k];
      });
    }
    cfg.enabled = !!cfg.enabled;
    cfg.useProxy = !!cfg.useProxy;
    try { localStorage.setItem(K_CFG, JSON.stringify(cfg)); return true; }
    catch (e) { return false; }
  }

  function getCfg() { return cfg; }

  /** 是否真的可用：开关打开 + 有 Key（走代理时不需要 Key） */
  function isReady() {
    if (!cfg.enabled) return false;
    if (!cfg.endpoint) return false;
    if (cfg.useProxy) return true;
    return !!(cfg.apiKey && cfg.apiKey.length > 8);
  }

  /* ---------------------------------------------------------------- *
   * 缓存（内存 + localStorage，保留 7 天）
   * ---------------------------------------------------------------- */
  function loadCache() {
    try {
      var raw = localStorage.getItem(K_CACHE);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') return o;
      }
    } catch (e) { /* 忽略 */ }
    return {};
  }

  var cacheDirty = false;
  function cacheGet(key) {
    var it = cache[key];
    if (!it) return null;
    if (Date.now() - (it.t || 0) > 7 * 24 * 3600 * 1000) { delete cache[key]; cacheDirty = true; return null; }
    return it.v;
  }
  function cacheSet(key, val) {
    cache[key] = { v: val, t: Date.now() };
    cacheDirty = true;
    // 控制体积：超过 400 条就清理最旧的
    var keys = Object.keys(cache);
    if (keys.length > 400) {
      keys.sort(function (a, b) { return (cache[a].t || 0) - (cache[b].t || 0); });
      keys.slice(0, keys.length - 400).forEach(function (k) { delete cache[k]; });
    }
    flushCache();
  }
  function flushCache() {
    if (!cacheDirty) return;
    try { localStorage.setItem(K_CACHE, JSON.stringify(cache)); cacheDirty = false; }
    catch (e) { /* 空间不足时放弃缓存，不影响主流程 */ }
  }

  function clearCache() {
    cache = {};
    cacheDirty = false;
    try { localStorage.removeItem(K_CACHE); } catch (e) { /* 忽略 */ }
  }

  /* ---------------------------------------------------------------- *
   * 请求
   * ---------------------------------------------------------------- */
  /** 统一调用，返回 Promise<文本>；失败 reject */
  function chat(messages, opts) {
    opts = opts || {};
    if (!isReady()) return Promise.reject(new Error('AI 未启用'));

    var url = cfg.endpoint.replace(/\/+$/, '') + '/chat/completions';
    var headers = { 'Content-Type': 'application/json' };
    if (!cfg.useProxy && cfg.apiKey) headers['Authorization'] = 'Bearer ' + cfg.apiKey;

    var body = {
      model: opts.model || cfg.model,
      messages: messages,
      temperature: opts.temperature != null ? opts.temperature : 0.3,
      max_tokens: opts.maxTokens || 800
    };
    // 千问兼容模式支持 response_format，但不是所有模型都支持，这里不强求

    var ctl = null;
    var timer = null;
    var settled = false;
    var timeoutMs = opts.timeout || cfg.timeout;

    var p = new Promise(function (resolve, reject) {
      function done(err, val) {
        if (settled) return;
        settled = true;
        if (timer) { clearTimeout(timer); timer = null; }
        if (err) reject(err); else resolve(val);
      }

      // 定时器兜底：即使 fetch 无法被 abort，也能按时结束，不会一直挂着
      timer = setTimeout(function () {
        try { if (ctl) ctl.abort(); } catch (e) { /* 忽略 */ }
        done(new Error('请求超时（' + Math.round(timeoutMs / 1000) + ' 秒）'));
      }, timeoutMs);

      if (typeof AbortController !== 'undefined') {
        try { ctl = new AbortController(); } catch (e) { ctl = null; }
      }

      var req;
      try {
        req = fetch(url, {
          method: 'POST',
          headers: headers,
          body: JSON.stringify(body),
          signal: ctl ? ctl.signal : undefined
        });
      } catch (e) {
        done(e);
        return;
      }

      req.then(function (r) {
        if (!r.ok) {
          return r.text().then(function (t) {
            var msg = 'HTTP ' + r.status;
            try {
              var j = JSON.parse(t);
              if (j && j.error && j.error.message) msg += '：' + j.error.message;
              else if (j && j.message) msg += '：' + j.message;
            } catch (e) { if (t) msg += '：' + String(t).slice(0, 160); }
            throw new Error(msg);
          });
        }
        return r.json();
      }).then(function (j) {
        var txt = '';
        try { txt = j.choices[0].message.content || ''; } catch (e) { txt = ''; }
        if (!txt) throw new Error('返回内容为空');
        done(null, txt);
      }).catch(function (e) {
        if (e && e.name === 'AbortError') done(new Error('请求超时（' + Math.round(timeoutMs / 1000) + ' 秒）'));
        else done(e);
      });
    });

    return p;
  }

  /** 从模型输出里抠出 JSON（容忍 ```json 包裹和前后废话） */
  function extractJSON(text) {
    if (!text) return null;
    var s = String(text).trim();
    // 去掉 ```json ... ```
    var fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) s = fence[1].trim();
    // 截取第一个 { 到最后一个 }
    var a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a >= 0 && b > a) s = s.slice(a, b + 1);
    try { return JSON.parse(s); } catch (e) { return null; }
  }

  /* ---------------------------------------------------------------- *
   * 查词：给语境义
   * ---------------------------------------------------------------- */
  var WORD_SYS = '你是一位严谨的四六级英语老师。只输出 JSON，不要任何解释文字或 Markdown 代码块。';

  function wordPrompt(word, context) {
    var ctx = context ? '句子：' + context : '（无上下文）';
    return [
      { role: 'system', content: WORD_SYS },
      {
        role: 'user',
        content: '请分析英文单词「' + word + '」。\n' + ctx + '\n\n'
          + '输出严格的 JSON：\n'
          + '{\n'
          + '  "word": "该词在句中的实际形态",\n'
          + '  "base": "原形（若不是原形则填，否则同 word）",\n'
          + '  "phonetic": "音标，没有就留空",\n'
          + '  "pos": "词性缩写，如 n. / v. / adj.",\n'
          + '  "sense": "该词在此句语境中的中文含义，简洁，不超过 20 字",\n'
          + '  "explain": "结合句子说明它在这里为什么是这个意思，不超过 40 字",\n'
          + '  "defs": ["通用中文释义1", "释义2"],\n'
          + '  "cet4": ["四级常考搭配1", "搭配2"]\n'
          + '}\n'
          + '要求：sense 必须贴合句子语境；explain 必须提到句子中的具体信息；defs 最多 3 条；cet4 最多 3 条，没有就给空数组。'
      }
    ];
  }

  /** 查词，返回 Promise<对象> */
  function explainWord(word, context) {
    var key = 'w:' + String(word || '').toLowerCase() + '|' + String(context || '').slice(0, 80);
    var cached = cacheGet(key);
    if (cached) return Promise.resolve(cached);

    return chat(wordPrompt(word, context), { maxTokens: 500, temperature: 0.2 }).then(function (txt) {
      var j = extractJSON(txt);
      if (!j || typeof j !== 'object') throw new Error('模型返回格式不正确');
      var out = {
        word: String(j.word || word),
        base: String(j.base || ''),
        phonetic: String(j.phonetic || ''),
        pos: String(j.pos || ''),
        sense: String(j.sense || ''),
        explain: String(j.explain || ''),
        defs: Array.isArray(j.defs) ? j.defs.slice(0, 3).map(String) : [],
        cet4: Array.isArray(j.cet4) ? j.cet4.slice(0, 3).map(String) : []
      };
      if (!out.sense && !out.defs.length) throw new Error('模型未给出释义');
      cacheSet(key, out);
      return out;
    });
  }

  /* ---------------------------------------------------------------- *
   * 句子分析
   * ---------------------------------------------------------------- */
  var SENT_SYS = '你是一位经验丰富的四六级英语教师，擅长把长难句拆解给基础一般的学生看。只输出 JSON，不要任何解释文字或 Markdown 代码块。';

  function sentencePrompt(sentence) {
    return [
      { role: 'system', content: SENT_SYS },
      {
        role: 'user',
        content: '请分析下面这个英文句子：\n\n' + sentence + '\n\n'
          + '输出严格的 JSON：\n'
          + '{\n'
          + '  "translation": "整句通顺的中文翻译",\n'
          + '  "structure": "句子结构，如：主谓宾 / 主系表 / 主谓双宾",\n'
          + '  "spine": { "en": "句子主干英文", "zh": "主干中文" },\n'
          + '  "clauses": [ { "type": "从句类型", "text": "该从句原文", "role": "它在句中作什么成分", "note": "简单说明" } ],\n'
          + '  "parts": [ { "text": "原文片段", "role": "主语/谓语/宾语/表语/定语/状语/补语/插入语/同位语", "note": "为什么是这个成分" } ],\n'
          + '  "points": [ { "name": "语法点名称", "detail": "一句话说明" } ],\n'
          + '  "trap": "学生最容易理解错的地方，没有就留空"\n'
          + '}\n'
          + '要求：parts 按句子顺序列出，覆盖句子的主要成分；clauses 只列真实存在的从句，没有就空数组；points 最多 3 条；translation 要像正常中文，不要逐词硬译。'
      }
    ];
  }

  function analyzeSentence(sentence) {
    var key = 's:' + String(sentence || '').slice(0, 120);
    var cached = cacheGet(key);
    if (cached) return Promise.resolve(cached);

    return chat(sentencePrompt(sentence), { maxTokens: 1200, temperature: 0.2 }).then(function (txt) {
      var j = extractJSON(txt);
      if (!j || typeof j !== 'object') throw new Error('模型返回格式不正确');
      var out = {
        translation: String(j.translation || ''),
        structure: String(j.structure || ''),
        spine: {
          en: String((j.spine && j.spine.en) || ''),
          zh: String((j.spine && j.spine.zh) || '')
        },
        clauses: Array.isArray(j.clauses) ? j.clauses.slice(0, 6).map(function (c) {
          return {
            type: String((c && c.type) || ''),
            text: String((c && c.text) || ''),
            role: String((c && c.role) || ''),
            note: String((c && c.note) || '')
          };
        }) : [],
        parts: Array.isArray(j.parts) ? j.parts.slice(0, 20).map(function (p) {
          return {
            text: String((p && p.text) || ''),
            role: String((p && p.role) || ''),
            note: String((p && p.note) || '')
          };
        }) : [],
        points: Array.isArray(j.points) ? j.points.slice(0, 3).map(function (p) {
          return {
            name: String((p && p.name) || ''),
            detail: String((p && p.detail) || '')
          };
        }) : [],
        trap: String(j.trap || '')
      };
      if (!out.translation) throw new Error('模型未给出译文');
      cacheSet(key, out);
      return out;
    });
  }

  /* ---------------------------------------------------------------- *
   * 连通性测试
   * ---------------------------------------------------------------- */
  function test() {
    if (!cfg.endpoint) return Promise.reject(new Error('请先填写接口地址'));
    if (!cfg.useProxy && !cfg.apiKey) return Promise.reject(new Error('请先填写 API Key'));
    var t0 = Date.now();
    return chat([{ role: 'user', content: '只回复两个字：可以' }], { maxTokens: 20, timeout: 20000 })
      .then(function (txt) {
        return { ok: true, ms: Date.now() - t0, reply: String(txt).trim().slice(0, 40), model: cfg.model };
      });
  }

  /* ---------------------------------------------------------------- *
   * 诊断：分步定位问题
   *   1. Key 格式检查
   *   2. 拉取模型列表（验证 Key 本身是否有效）
   *   3. 用当前模型发一条最小请求
   * ---------------------------------------------------------------- */
  /**
   * 读取可用模型列表。
   * 不传参数时沿用已保存配置（诊断用）；传入 { endpoint, apiKey } 时按表单当前值请求，
   * 成功返回去重后的模型 id 数组。
   */
  function listModels(opts) {
    opts = opts || {};
    var hasOverride = opts.endpoint != null || opts.apiKey != null;
    var endpoint = String(opts.endpoint != null ? opts.endpoint : (cfg.endpoint || '')).trim();
    var apiKey = String(opts.apiKey != null ? opts.apiKey : (cfg.apiKey || '')).trim();
    var useProxy = opts.useProxy != null ? !!opts.useProxy : (hasOverride ? false : !!cfg.useProxy);
    var timeoutMs = opts.timeout || cfg.timeout || 20000;

    if (!endpoint) return Promise.reject(new Error('请先填写接口地址'));
    if (!useProxy && !apiKey) return Promise.reject(new Error('请先填写 API Key'));

    var url = endpoint.replace(/\/+$/, '') + '/models';
    var headers = {};
    if (!useProxy && apiKey) headers['Authorization'] = 'Bearer ' + apiKey;

    var ctl = null;
    var timer = null;
    var settled = false;

    return new Promise(function (resolve, reject) {
      function done(err, val) {
        if (settled) return;
        settled = true;
        if (timer) { clearTimeout(timer); timer = null; }
        if (err) reject(err); else resolve(val);
      }

      timer = setTimeout(function () {
        try { if (ctl) ctl.abort(); } catch (e) { /* 忽略 */ }
        done(new Error('请求超时（' + Math.round(timeoutMs / 1000) + ' 秒）'));
      }, timeoutMs);

      if (typeof AbortController !== 'undefined') {
        try { ctl = new AbortController(); } catch (e) { ctl = null; }
      }

      var req;
      try {
        req = fetch(url, { method: 'GET', headers: headers, signal: ctl ? ctl.signal : undefined });
      } catch (e) {
        done(e);
        return;
      }

      req.then(function (r) {
        if (!r.ok) {
          return r.text().then(function (t) {
            var msg = 'HTTP ' + r.status;
            try {
              var j = JSON.parse(t);
              if (j && j.error && j.error.message) msg += '：' + j.error.message;
              else if (j && j.message) msg += '：' + j.message;
            } catch (e) { if (t) msg += '：' + String(t).slice(0, 160); }
            throw new Error(msg);
          });
        }
        return r.json();
      }).then(function (j) {
        var arr = (j && (j.data || j.models)) || [];
        var out = [];
        for (var i = 0; i < arr.length; i++) {
          var m = arr[i];
          var id = typeof m === 'string' ? m : (m && (m.id || m.name));
          id = id == null ? '' : String(id).trim();
          if (id && out.indexOf(id) < 0) out.push(id);
        }
        done(null, out);
      }).catch(function (e) {
        if (e && e.name === 'AbortError') done(new Error('请求超时（' + Math.round(timeoutMs / 1000) + ' 秒）'));
        else done(e);
      });
    });
  }

  function diagnose() {
    var steps = [];
    function add(name, ok, detail) {
      steps.push({ name: name, ok: ok, detail: detail });
    }

    // 1. Key 格式
    var key = cfg.apiKey || '';
    var keyTrim = key.trim();
    if (!cfg.useProxy) {
      if (!key) {
        add('Key 格式', false, '没有填写 API Key');
        return Promise.resolve(steps);
      }
      if (key !== keyTrim) {
        add('Key 格式', false, 'Key 首尾有空格或换行，请重新复制');
      } else if (/[\*\.]{3,}/.test(key) || key.indexOf('*') >= 0) {
        add('Key 格式', false, 'Key 里含 * 号，这是被打码的显示文本，不是真实 Key。请到控制台点「复制」拿完整 Key');
      } else if (!/^sk-/.test(key)) {
        add('Key 格式', false, 'Key 通常以 sk- 开头，当前是 "' + key.slice(0, 6) + '…"');
      } else if (key.length < 20) {
        add('Key 格式', false, 'Key 太短（' + key.length + ' 字符），可能没复制完整');
      } else {
        add('Key 格式', true, '长度 ' + key.length + '，以 sk- 开头');
      }
    } else {
      add('Key 格式', true, '走代理模式，不需要 Key');
    }

    if (steps.length && steps[0].ok === false) return Promise.resolve(steps);

    // 2. 模型列表
    return listModels().then(function (models) {
      add('Key 有效性', true, 'Key 有效，该账号可用 ' + models.length + ' 个模型');
      // 3. 当前模型是否在列表里
      if (models.length) {
        var hit = models.some(function (m) { return m === cfg.model; });
        if (hit) {
          add('当前模型', true, cfg.model + ' 在可用列表中');
        } else {
          add('当前模型', false, '「' + cfg.model + '」不在可用列表中。可用模型：' + models.slice(0, 8).join('、') + (models.length > 8 ? ' 等' : ''));
        }
      }
      return steps;
    }).catch(function (e) {
      var msg = e && e.message ? e.message : String(e);
      if (/401/.test(msg)) {
        add('Key 有效性', false, 'Key 被服务器拒绝（401）。可能原因：Key 复制不完整、已被重置或删除、或不属于这个平台');
      } else if (/404/.test(msg)) {
        add('Key 有效性', false, '接口地址找不到（404）。当前地址：' + cfg.endpoint + '，请确认是否正确');
      } else if (/403/.test(msg)) {
        add('Key 有效性', false, 'Key 无权限（403）。可能需要在控制台开通对应模型服务');
      } else {
        add('Key 有效性', false, msg);
      }
      return steps;
    });
  }

  /* ---------------------------------------------------------------- *
   * 对外
   * ---------------------------------------------------------------- */
  root.CETAI = {
    getCfg: getCfg,
    saveCfg: saveCfg,
    isReady: isReady,
    explainWord: explainWord,
    analyzeSentence: analyzeSentence,
    test: test,
    diagnose: diagnose,
    listModels: listModels,
    clearCache: clearCache,
    cacheSize: function () { return Object.keys(cache).length; },
    extractJSON: extractJSON
  };

})(typeof window !== 'undefined' ? window : this);
