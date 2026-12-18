/*!
 * cet-free · 句子分析引擎
 * 纯函数、零依赖。浏览器暴露 window.CETSentence，Node 可 require。
 *
 * 能力：
 *   1. 分句（处理引号、分号、逗号前的连接词）
 *   2. 词性推断（功能词表 + 后缀规则 + 位置规则）
 *   3. 成分识别：主语 / 谓语 / 宾语 / 表语 / 定语 / 状语 / 补语 / 插入语
 *   4. 从句识别：定语从句 / 状语从句 / 宾语从句 / 主语从句 / 同位语从句
 *   5. 主干提取 + 中文直译（逐词生活化译法 + 句式模板）
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.CETSentence = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ================================================================ *
   * 一、词表
   * ================================================================ */
  var ARTICLES = { a: 1, an: 1, the: 1 };
  var PREPS = {
    of: 1, in: 1, on: 1, at: 1, to: 1, for: 1, from: 1, with: 1, without: 1, by: 1,
    about: 1, against: 1, among: 1, around: 1, before: 1, after: 1, behind: 1, below: 1,
    beneath: 1, beside: 1, between: 1, beyond: 1, during: 1, except: 1, inside: 1,
    outside: 1, over: 1, through: 1, throughout: 1, toward: 1, towards: 1, under: 1,
    until: 1, upon: 1, within: 1, across: 1, along: 1, via: 1, per: 1, despite: 1,
    unlike: 1, concerning: 1, regarding: 1, including: 1, considering: 1
  };
  var CONJ_COORD = { and: 1, but: 1, or: 1, nor: 1, yet: 1, so: 1, for: 1 };
  var CONJ_SUB = {
    because: 1, although: 1, though: 1, if: 1, unless: 1, while: 1, whereas: 1,
    since: 1, after: 1, before: 1, when: 1, whenever: 1, where: 1, wherever: 1,
    as: 1, once: 1, till: 1, until: 1, whether: 1, suppose: 1, provided: 1,
    given: 1, even: 1, than: 1, so: 1, such: 1, in: 1, on: 1, by: 1, with: 1
  };
  var RELATIVE = { who: 1, whom: 1, whose: 1, which: 1, that: 1, where: 1, when: 1, why: 1 };
  var AUX = {
    be: 1, am: 1, is: 1, are: 1, was: 1, were: 1, been: 1, being: 1,
    have: 1, has: 1, had: 1, having: 1,
    do: 1, does: 1, did: 1, done: 1,
    will: 1, would: 1, shall: 1, should: 1, can: 1, could: 1,
    may: 1, might: 1, must: 1, ought: 1, need: 1, dare: 1
  };
  var PRON_SUBJ = {
    i: '我', you: '你', he: '他', she: '她', it: '它', we: '我们',
    they: '他们', who: '谁', that: '那', this: '这', these: '这些', those: '那些',
    everyone: '每个人', everybody: '每个人', someone: '某人', somebody: '某人',
    anyone: '任何人', nobody: '没有人', none: '没有一个', one: '一个人',
    something: '某事', anything: '任何事', nothing: '没有什么', everything: '一切'
  };
  var PRON_OBJ = {
    me: '我', you: '你', him: '他', her: '她', it: '它', us: '我们', them: '他们',
    whom: '谁', this: '这', that: '那', these: '这些', those: '那些'
  };
  var POSS = {
    my: '我的', your: '你的', his: '他的', her: '她的', its: '它的',
    our: '我们的', their: '他们的', whose: '谁的'
  };
  var DEMON = { this: 1, that: 1, these: 1, those: 1, such: 1, another: 1, other: 1, both: 1, all: 1, each: 1, every: 1, either: 1, neither: 1, some: 1, any: 1, no: 1, many: 1, much: 1, few: 1, little: 1, more: 1, most: 1, several: 1 };

  /** 高频动词（原形） */
  var VERBS = 'be have do say get make go know take see come think look want give use find tell ask work seem feel try leave call keep let begin help show hear play run move like live believe hold bring happen write provide sit stand lose pay meet include continue set learn change lead understand watch follow stop create speak read allow add spend grow open walk win offer remember love consider appear buy wait serve die send expect build stay fall cut reach kill remain suggest raise pass sell require report decide pull return explain hope develop carry break receive agree support hit produce eat cover catch draw choose cause point listen realize place close involve increase reduce improve achieve avoid prevent protect provide establish maintain obtain perform promote pursue reflect replace represent restrict reveal satisfy sustain transform vary adapt adjust adopt affect afford announce anticipate appreciate approach assume attach attempt attract';

  var VERB_SET = {};
  VERBS.split(/\s+/).forEach(function (v) { if (v) VERB_SET[v] = 1; });

  /** 不规则过去式 → 原形 */
  var IRREG = {
    was: 'be', were: 'be', been: 'be', being: 'be', am: 'be', is: 'be', are: 'be',
    had: 'have', has: 'have', did: 'do', done: 'do', does: 'do',
    said: 'say', made: 'make', went: 'go', gone: 'go', got: 'get', gotten: 'get',
    knew: 'know', known: 'know', took: 'take', taken: 'take', saw: 'see', seen: 'see',
    came: 'come', thought: 'think', took2: 'take', gave: 'give', given: 'give',
    found: 'find', told: 'tell', felt: 'feel', left: 'leave', kept: 'keep',
    began: 'begin', begun: 'begin', helped: 'help', showed: 'show', shown: 'show',
    heard: 'hear', ran: 'run', ran2: 'run', moved: 'move', lived: 'live',
    believed: 'believe', held: 'hold', brought: 'bring', happened: 'happen',
    written: 'write', wrote: 'write', provided: 'provide', sat: 'sit', stood: 'stand',
    lost: 'lose', paid: 'pay', met: 'meet', included: 'include', continued: 'continue',
    set2: 'set', learned: 'learn', changed: 'change', led: 'lead', understood: 'understand',
    watched: 'watch', followed: 'follow', stopped: 'stop', created: 'create',
    spoke: 'speak', spoken: 'speak', read2: 'read', allowed: 'allow', added: 'add',
    spent: 'spend', grew: 'grow', grown: 'grow', opened: 'open', walked: 'walk',
    won: 'win', offered: 'offer', remembered: 'remember', loved: 'love',
    considered: 'consider', appeared: 'appear', bought: 'buy', waited: 'wait',
    served: 'serve', died: 'die', sent: 'send', expected: 'expect', built: 'build',
    stayed: 'stay', fell: 'fall', fallen: 'fall', cut2: 'cut', reached: 'reach',
    killed: 'kill', remained: 'remain', suggested: 'suggest', raised: 'raise',
    passed: 'pass', sold: 'sell', required: 'require', reported: 'report',
    decided: 'decide', pulled: 'pull', returned: 'return', explained: 'explain',
    hoped: 'hope', developed: 'develop', carried: 'carry', broke: 'break',
    broken: 'break', received: 'receive', agreed: 'agree', supported: 'support',
    produced: 'produce', ate: 'eat', eaten: 'eat', covered: 'cover', caught: 'catch',
    drew: 'draw', drawn: 'draw', chose: 'choose', chosen: 'choose', caused: 'cause',
    pointed: 'point', listened: 'listen', realized: 'realize', placed: 'place',
    closed: 'close', involved: 'involve', increased: 'increase', reduced: 'reduce',
    improved: 'improve', achieved: 'achieve', avoided: 'avoid', prevented: 'prevent',
    protected: 'protect', established: 'establish', maintained: 'maintain',
    obtained: 'obtain', performed: 'perform', promoted: 'promote', pursued: 'pursue',
    reflected: 'reflect', replaced: 'replace', represented: 'represent',
    restricted: 'restrict', revealed: 'reveal', satisfied: 'satisfy',
    sustained: 'sustain', transformed: 'transform', varied: 'vary', adapted: 'adapt',
    adjusted: 'adjust', adopted: 'adopt', affected: 'affect', afforded: 'afford',
    announced: 'announce', anticipated: 'anticipate', appreciated: 'appreciate',
    approached: 'approach', assumed: 'assume', attached: 'attach', attempted: 'attempt',
    attracted: 'attract', arose: 'arise', arisen: 'arise', became: 'become',
    began2: 'begin', bore: 'bear', borne: 'bear', bound: 'bind', bit: 'bite',
    bled: 'bleed', blew: 'blow', blown: 'blow', burned: 'burn', burst: 'burst',
    dealt: 'deal', dug: 'dig', dove: 'dive', drew2: 'draw', drove: 'drive',
    driven: 'drive', fed: 'feed', fought: 'fight', fled: 'flee', flew: 'fly',
    flown: 'fly', forbade: 'forbid', forbidden: 'forbid', forgot: 'forget',
    forgotten: 'forget', forgave: 'forgive', forgiven: 'forgive', froze: 'freeze',
    frozen: 'freeze', hung: 'hang', hid: 'hide', hidden: 'hide', hurt: 'hurt',
    laid: 'lay', lent: 'lend', lay: 'lie', lain: 'lie', lit: 'light',
    meant: 'mean', rode: 'ride', ridden: 'ride', rang: 'ring', rung: 'ring',
    rose: 'rise', risen: 'rise', sought: 'seek', shook: 'shake', shaken: 'shake',
    shot: 'shoot', slept: 'sleep', slid: 'slide', sang: 'sing', sung: 'sing',
    sank: 'sink', sunk: 'sink', spread2: 'spread', sprang: 'spring', stole: 'steal',
    stolen: 'steal', stuck: 'stick', struck: 'strike', swore: 'swear', sworn: 'swear',
    swept: 'sweep', swam: 'swim', swum: 'swim', swung: 'swing', taught: 'teach',
    tore: 'tear', torn: 'tear', threw: 'throw', thrown: 'throw', woke: 'wake',
    woken: 'wake', wore: 'wear', worn: 'wear', wept: 'weep', wound: 'wind'
  };

  /** 后缀 → 词性 */
  var SUFFIX = [
    ['ingly', 'adv'], ['ously', 'adv'], ['fully', 'adv'], ['ably', 'adv'], ['ibly', 'adv'], ['edly', 'adv'], ['ly', 'adv'],
    ['ation', 'n'], ['ition', 'n'], ['ution', 'n'], ['sion', 'n'], ['tion', 'n'], ['sure', 'n'], ['ture', 'n'],
    ['ment', 'n'], ['ness', 'n'], ['ance', 'n'], ['ence', 'n'], ['ency', 'n'], ['ancy', 'n'],
    ['ity', 'n'], ['ety', 'n'], ['ism', 'n'], ['ist', 'n'], ['ship', 'n'], ['hood', 'n'], ['dom', 'n'],
    ['age', 'n'], ['ury', 'n'], ['ery', 'n'], ['ory', 'n'],
    ['ing', 'v-ing'], ['ied', 'v-ed'], ['ed', 'v-ed'],
    ['ous', 'adj'], ['ful', 'adj'], ['less', 'adj'], ['able', 'adj'], ['ible', 'adj'],
    ['ive', 'adj'], ['ial', 'adj'], ['ical', 'adj'], ['ant', 'adj'], ['ent', 'adj'],
    ['ary', 'adj'], ['ish', 'adj'], ['ese', 'adj'], ['like', 'adj'], ['ic', 'adj'], ['al', 'adj'],
    ['est', 'adj'], ['er', 'adj'], ['ize', 'v'], ['ise', 'v'], ['ify', 'v'], ['ate', 'v']
  ];

  /* ================================================================ *
   * 二、词性标注
   * ================================================================ */
  function isCapitalized(w) { return /^[A-Z]/.test(w); }

  function suffixTag(low) {
    for (var i = 0; i < SUFFIX.length; i++) {
      var s = SUFFIX[i];
      if (low.length > s[0].length + 1 && low.slice(-s[0].length) === s[0]) return s[1];
    }
    return null;
  }

  function verbBase(low) {
    if (VERB_SET[low]) return low;
    if (IRREG[low]) return IRREG[low];
    // -s / -es
    if (/ies$/.test(low) && VERB_SET[low.slice(0, -3) + 'y']) return low.slice(0, -3) + 'y';
    if (/es$/.test(low) && VERB_SET[low.slice(0, -2)]) return low.slice(0, -2);
    if (/s$/.test(low) && VERB_SET[low.slice(0, -1)]) return low.slice(0, -1);
    // -ed
    if (/ied$/.test(low) && VERB_SET[low.slice(0, -3) + 'y']) return low.slice(0, -3) + 'y';
    if (/ed$/.test(low)) {
      if (VERB_SET[low.slice(0, -2)]) return low.slice(0, -2);
      if (VERB_SET[low.slice(0, -1)]) return low.slice(0, -1);
      var dbl = low.slice(0, -2);
      if (/([b-df-hj-np-tv-z])\1$/.test(dbl) && VERB_SET[dbl.slice(0, -1)]) return dbl.slice(0, -1);
    }
    // -ing
    if (/ying$/.test(low) && VERB_SET[low.slice(0, -4) + 'ie']) return low.slice(0, -4) + 'ie';
    if (/ing$/.test(low)) {
      if (VERB_SET[low.slice(0, -3)]) return low.slice(0, -3);
      if (VERB_SET[low.slice(0, -3) + 'e']) return low.slice(0, -3) + 'e';
      var d2 = low.slice(0, -3);
      if (/([b-df-hj-np-tv-z])\1$/.test(d2) && VERB_SET[d2.slice(0, -1)]) return d2.slice(0, -1);
    }
    return null;
  }

  function isVerbWord(low) { return !!verbBase(low); }

  /** 给一个 token 打词性 */
  function tagToken(tk, prevTag) {
    var low = tk.toLowerCase();
    if (ARTICLES[low]) return 'art';
    if (POSS[low]) return 'poss';
    if (PRON_SUBJ[low] || PRON_OBJ[low]) return 'pron';
    if (DEMON[low]) return 'det';
    if (PREPS[low] && !VERB_SET[low]) return 'prep';
    if (CONJ_COORD[low]) return 'conj';
    if (AUX[low]) return 'aux';
    if (/['\u2019](s|re|ve|ll|d|m|t)$/.test(low)) return 'v';
    if (/^(not|n't|never|very|too|also|just|only|even|still|already|always|often|sometimes|usually|hardly|seldom|rather|quite|almost|nearly|really|actually|however|therefore|thus|moreover|furthermore|besides|meanwhile|instead|otherwise|soon|later|then|now|here|there|today|yesterday|tomorrow|again|once|twice|away|back|down|up|out|off|over|around|through|along|together|alone|apart|aside|forward|backward|abroad|home)$/.test(low)) return 'adv';
    if (CONJ_SUB[low] && !VERB_SET[low]) return 'sub';
    if (RELATIVE[low] && prevTag === 'noun') return 'rel';
    if (/^\d/.test(low)) return 'num';
    if (isVerbWord(low)) return 'v';
    if (isCapitalized(tk) && tk.length > 1) return 'prop';
    var st = suffixTag(low);
    if (st) return st;
    // 默认：名词
    return 'n';
  }

  /* ================================================================ *
   * 三、分词
   * ================================================================ */
  function tokenize(text) {
    var out = [];
    var re = /([A-Za-z]+(?:['\u2019][A-Za-z]+)?)|(\d+(?:\.\d+)?)|([^\sA-Za-z\d])/g;
    var m, idx = 0;
    while ((m = re.exec(text))) {
      var raw = m[0];
      if (m[1]) out.push({ raw: raw, low: raw.toLowerCase(), kind: 'w', start: idx });
      else if (m[2]) out.push({ raw: raw, low: raw, kind: 'num', start: idx });
      else out.push({ raw: raw, low: raw, kind: 'p', start: idx });
      idx += raw.length + 1;
    }
    return out;
  }

  /* ================================================================ *
   * 四、分句
   * ================================================================ */
  function splitSentences(text) {
    if (!text) return [];
    var parts = [];
    var buf = '';
    var inQuote = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ch === '"' || ch === '\u201c' || ch === '\u201d') inQuote = !inQuote;
      buf += ch;
      if (!inQuote && /[.!?]/.test(ch)) {
        // 后面是空格 + 大写 或 结尾
        var next = text.slice(i + 1).replace(/^\s+/, '');
        if (!next || /^[A-Z\u4e00-\u9fa5"'()]/.test(next)) {
          if (buf.trim()) parts.push(buf.trim());
          buf = '';
        }
      }
    }
    if (buf.trim()) parts.push(buf.trim());
    return parts;
  }

  /* ================================================================ *
   * 五、成分识别
   * ================================================================ */
  var ROLE = {
    S: { key: 'S', label: '主语', color: '#1c5fa8', desc: '句子谈论的对象，回答「谁 / 什么」' },
    V: { key: 'V', label: '谓语', color: '#b23a2e', desc: '说明主语的动作或状态' },
    O: { key: 'O', label: '宾语', color: '#0e6b5b', desc: '动作的承受者，回答「做什么 / 对谁」' },
    P: { key: 'P', label: '表语', color: '#3f6486', desc: '系动词后说明主语身份或性质' },
    C: { key: 'C', label: '补语', color: '#9a5a12', desc: '补充说明宾语或主语' },
    ATTR: { key: 'ATTR', label: '定语', color: '#6b7a73', desc: '修饰名词，回答「什么样的 / 哪个」' },
    ADV: { key: 'ADV', label: '状语', color: '#8a6d3b', desc: '修饰动作，说明时间 / 地点 / 原因 / 方式' },
    INS: { key: 'INS', label: '插入语', color: '#9aa8a1', desc: '补充说明，去掉不影响句子结构' },
    CONJ: { key: 'CONJ', label: '连接词', color: '#9aa8a1', desc: '连接词、短语或从句' }
  };

  /* ---------------------------------------------------------------- *
   * 从句 / 插入语切分：算出主句从哪开始，并记录从句位置
   * ---------------------------------------------------------------- */
  function detectClauses(tokens) {
    var n = tokens.length, i;
    var clauses = [];
    var skip = {};          // 属于从句内部的 token 下标
    var mainStart = 0;

    // 1. 句首状语从句：sub 开头 ... 逗号
    if (n && tokens[0].tag === 'sub' && !VERB_SET[tokens[0].low]) {
      for (i = 0; i < n; i++) {
        if (tokens[i].kind === 'p' && tokens[i].raw === ',') {
          clauses.push({ type: 'adverbial', from: 0, to: i, word: tokens[0].raw, label: labelForSub(tokens[0].low), desc: descForSub(tokens[0].low) });
          for (var k = 0; k <= i; k++) skip[k] = 1;
          mainStart = i + 1;
          break;
        }
      }
    }

    // 2. 句首介词短语作状语：prep ... 直到遇到动词前的主语
    if (mainStart === 0 && n && tokens[0].tag === 'prep') {
      for (i = 1; i < n; i++) {
        if (tokens[i].kind === 'p' && tokens[i].raw === ',') { mainStart = i + 1; break; }
        if (tokens[i].tag === 'v' || tokens[i].tag === 'aux') { break; }
      }
    }

    // 3. 句中插入语：, ... , 之间且不是从句
    for (i = 0; i < n; i++) {
      if (tokens[i].kind === 'p' && tokens[i].raw === ',') {
        var j = i + 1, end = -1;
        for (; j < n; j++) {
          if (tokens[j].kind === 'p' && (tokens[j].raw === ',' || tokens[j].raw === ',')) { end = j; break; }
          if (tokens[j].kind === 'p' && /[;.!?]/.test(tokens[j].raw)) break;
        }
        if (end > i + 1) {
          var seg = tokens.slice(i + 1, end);
          var hasVerb = seg.some(function (x) { return x.tag === 'v' || x.tag === 'aux'; });
          var hasSub = seg.some(function (x) { return x.tag === 'sub'; });
          var startsRel = seg.length && (RELATIVE[seg[0].low] || seg[0].low === 'said' || seg[0].low === 'says');
          if (hasSub || (startsRel && hasVerb)) {
            clauses.push({
              type: startsRel ? 'parenthetical' : 'adverbial',
              from: i + 1, to: end,
              word: seg[0] ? seg[0].raw : '',
              label: startsRel ? '插入语（引述）' : labelForSub(seg[0] ? seg[0].low : ''),
              desc: startsRel ? '交代说话人和身份，去掉不影响主句' : descForSub(seg[0] ? seg[0].low : '')
            });
          } else if (!hasVerb && seg.length <= 6 && seg.every(function (x) { return x.kind !== 'p'; })) {
            // 简短名词性插入语，如 ", professor of Food Agriculture,"
            clauses.push({ type: 'appositive', from: i + 1, to: end, word: seg[0].raw, label: '插入语（同位说明）', desc: '对前面的名词做补充说明' });
          }
          i = end;
        }
      }
    }

    // 4. 定语从句 / 宾语从句
    for (i = 0; i < n; i++) {
      var w = tokens[i].low;
      if (skip[i]) continue;
      if (RELATIVE[w] && i > 0 && (tokens[i - 1].tag === 'n' || tokens[i - 1].tag === 'prop') && !clauses.some(function (c) { return i >= c.from && i < c.to; })) {
        var ce = n;
        // 定语从句边界：关系词 + 第一个动词（含助动词链）后，再遇到「非副词/非介词」的新词就结束
        // 因为从句内部只有一个谓语，之后的词属于主句
        var seenVerb = false;
        for (var q = i + 1; q < n; q++) {
          var tq = tokens[q];
          if (tq.kind === 'p') {
            if (/[,;.!?]/.test(tq.raw)) { ce = q; break; }
            continue;
          }
          if (tq.tag === 'v' || tq.tag === 'aux') { seenVerb = true; continue; }
          if (seenVerb && tq.tag !== 'adv' && tq.tag !== 'prep' &&
              tq.tag !== 'n' && tq.tag !== 'prop' && tq.tag !== 'num') { ce = q; break; }
        }
        clauses.push({ type: 'attributive', from: i, to: ce, word: tokens[i].raw, label: '定语从句', desc: '修饰前面的名词「' + tokens[i - 1].raw + '」' });
      } else if (w === 'that' && i > 0 && (tokens[i - 1].tag === 'v' || tokens[i - 1].tag === 'aux')) {
        var te = n;
        for (var q2 = i; q2 < n; q2++) { if (tokens[q2].kind === 'p' && /[,;.!?]/.test(tokens[q2].raw)) { te = q2; break; } }
        clauses.push({ type: 'object', from: i, to: te, word: tokens[i].raw, label: '宾语从句', desc: '作前面动词的宾语' });
      } else if (w === 'whether' && i === 0) {
        var we = n;
        for (var q3 = i + 1; q3 < n; q3++) {
          if (tokens[q3].tag === 'v' || tokens[q3].tag === 'aux') {
            we = q3; break;
          }
        }
        clauses.push({ type: 'subject', from: 0, to: we, word: tokens[0].raw, label: '主语从句', desc: '整个从句作主句的主语' });
        mainStart = we;
      }
    }

    var subjCl = null;
    clauses.forEach(function (c) { if (c.type === 'subject') subjCl = c; });
    return {
      clauses: clauses,
      skip: skip,
      mainStart: mainStart,
      subjectClauseAt: function (i) { return !!(subjCl && i >= subjCl.from && i < subjCl.to); },
      clauseAt: function (i) {
        for (var q = 0; q < clauses.length; q++) {
          if (i >= clauses[q].from && i < (clauses[q].to == null ? 1e9 : clauses[q].to)) return clauses[q];
        }
        return null;
      }
    };
  }

  function labelForSub(w) {
    if (/^(because|since|as|for)$/.test(w)) return '原因状语从句';
    if (/^(if|unless|provided|suppose|given)$/.test(w)) return '条件状语从句';
    if (/^(although|though|even|while|whereas)$/.test(w)) return '让步/对比状语从句';
    if (/^(when|whenever|after|before|until|till|once)$/.test(w)) return '时间状语从句';
    if (/^(where|wherever)$/.test(w)) return '地点状语从句';
    if (/^(than)$/.test(w)) return '比较状语从句';
    if (/^(so|such)$/.test(w)) return '结果状语从句';
    if (/^(whether)$/.test(w)) return '主语/宾语从句';
    return '状语从句';
  }
  function descForSub(w) {
    if (/^(because|since|as|for)$/.test(w)) return '说明主句发生的原因';
    if (/^(if|unless|provided|suppose|given)$/.test(w)) return '说明主句成立的条件';
    if (/^(although|though|even|while|whereas)$/.test(w)) return '表示转折或对比';
    if (/^(when|whenever|after|before|until|till|once)$/.test(w)) return '说明动作发生的时间';
    if (/^(where|wherever)$/.test(w)) return '说明地点';
    if (/^(than)$/.test(w)) return '与主句做比较';
    if (/^(so|such)$/.test(w)) return '说明结果';
    return '修饰主句';
  }

  /**
   * 逐词标注成分。
   * 返回 { tokens:[{raw, tag, role, roleNote}], main:{S,V,O}, notes:[] }
   */
  function analyzeTokens(tokens) {
    var n = tokens.length;
    var i;
    // 1. 基础词性
    var prevTag = null;
    for (i = 0; i < n; i++) {
      if (tokens[i].kind === 'w' || tokens[i].kind === 'num') {
        tokens[i].tag = tagToken(tokens[i].raw, prevTag);
        prevTag = tokens[i].tag;
      } else {
        tokens[i].tag = 'punct';
      }
      tokens[i].role = null;
    }

    // 先做从句切分（主谓识别要用）
    var clauseInfo = detectClauses(tokens);
    var clauses = clauseInfo.clauses;

    // 2. 找主句的主谓语：跳过句首状语 / 从句 / 插入语
    var sIdx = -1, vIdx = -1;
    var start = clauseInfo.mainStart;

    // 把从句内部的 token 排除在主语搜索之外
    var inClause = {};
    clauseInfo.clauses.forEach(function (c) {
      for (var q = c.from; q < Math.min(n, c.to); q++) inClause[q] = 1;
    });

    for (i = start; i < n; i++) {
      var t = tokens[i];
      if (t.kind === 'p') {
        // 逗号后如果紧跟的是新分句，说明前面不是主句，继续往后
        continue;
      }
      // 从句内部的词不参与主句主谓判断
      if (inClause[i] && !clauseInfo.subjectClauseAt(i)) continue;
      if (t.tag === 'v' || t.tag === 'aux' || t.tag === 'v-ing' || t.tag === 'v-ed') {
        // 出现在主语前 → 可能是祈使句，或以动词开头的从句
        if (sIdx < 0) { vIdx = i; break; }
        vIdx = i; break;
      }
      var isSubjCandidate = (t.tag === 'pron' || t.tag === 'n' || t.tag === 'prop' ||
                             t.tag === 'num' || t.tag === 'det' || t.tag === 'art' ||
                             t.tag === 'adj' || t.tag === 'poss');
      if (isSubjCandidate) {
        if (sIdx < 0) sIdx = i;
        continue;
      }
      if (t.tag === 'prep') continue;
      if (t.tag === 'adv') continue;
      if (t.tag === 'conj' || t.tag === 'sub') {
        // 并列连接词说明前一段是完整的，可以停
        if (t.low === 'and' || t.low === 'but' || t.low === 'or') continue;
        continue;
      }
    }

    // 主谓顺序可能颠倒（Students who study hard usually get ...）：主句动词应在定语从句之后
    if (vIdx > sIdx && vIdx >= 0) {
      var inAttr = false;
      for (i = sIdx; i < n; i++) {
        var ca = clauseInfo.clauseAt(i);
        if (ca && ca.type === 'attributive') { inAttr = true; continue; }
        if (inAttr && !ca && (tokens[i].tag === 'v' || tokens[i].tag === 'aux') && i > vIdx) { break; }
      }
    }

    // 3. 标记
    var mainS = [], mainV = [], mainO = [];
    var notes = [];

    if (sIdx >= 0 && sIdx < n && (vIdx > sIdx || vIdx < 0)) {
      var sEnd = (vIdx > sIdx) ? vIdx : n;
      for (i = sIdx; i < sEnd; i++) {
        if (tokens[i].kind === 'p') continue;
        // 定语从句等从句内部的词不算主句主语
        if (inClause[i] && !clauseInfo.subjectClauseAt(i)) {
          var sc = clauseInfo.clauseAt(i);
          if (!(sc && sc.type === 'subject')) continue;
        }
        tokens[i].role = 'S';
        mainS.push(tokens[i].raw);
      }
      // 主句动词若在定语从句之后，把中间漏掉的修饰词补进主语
      if (vIdx > sEnd) {
        for (i = sEnd; i < vIdx; i++) {
          if (tokens[i].kind === 'p') continue;
          if (inClause[i]) continue;
          if (tokens[i].tag === 'adv') { tokens[i].role = 'ADV'; continue; }
        }
      }
    }
    if (vIdx >= 0) {
      var vEnd = vIdx + 1;
      while (vEnd < n) {
        var vt = tokens[vEnd];
        if (vt.tag === 'adv' && /^(not|never|always|often|also|just|still|already|really|even|necessarily|usually|sometimes|generally|actually|probably|definitely|certainly|nearly|almost|hardly|merely|simply)$/.test(vt.low)) { vEnd++; continue; }
        if (vt.tag === 'aux') { vEnd++; continue; }
        if (vt.low === "n't") { vEnd++; continue; }
        if (vt.tag === 'v' && vEnd > vIdx && /^(been|being|got|gotten|done|made)$/.test(vt.low)) { vEnd++; continue; }
        break;
      }
      for (i = vIdx; i < vEnd; i++) {
        tokens[i].role = 'V';
        mainV.push(tokens[i].raw);
      }
    }

    // 4. 系动词判断 → 表语
    var copula = false;
    if (vIdx >= 0) {
      var LINK = /^(is|are|was|were|am|be|been|being|seem|seems|seemed|become|becomes|became|remain|remains|remained|feel|feels|felt|look|looks|looked|appear|appears|appeared|stay|stays|stayed|grow|grows|grew|turn|turns|turned|prove|proves|proved|sound|sounds|sounded|taste|tastes|tasted|smell|smells|smelled)$/;
      // 只看谓语链里的「最后一个实义动词」，它决定是系表还是动宾
      var lastVerb = null;
      for (var ci = vIdx; ci < Math.min(n, vIdx + 5); ci++) {
        if (tokens[ci].role !== 'V') break;
        if (tokens[ci].tag === 'v' && !AUX[tokens[ci].low]) lastVerb = tokens[ci].low;
        else if (LINK.test(tokens[ci].low)) lastVerb = tokens[ci].low;
      }
      if (lastVerb && LINK.test(lastVerb)) copula = true;
    }

    // 5. 谓语后：宾语 / 表语
    if (vIdx >= 0) {
      var after = vIdx + 1;
      while (after < n && tokens[after].role === 'V') after++;
      var oEnd = n;
      // 遇到插入语 / 分号 / 新分句就结束
      for (i = after; i < n; i++) {
        var tk = tokens[i];
        if (tk.kind === 'p') {
          if (/[.!?]/.test(tk.raw)) { oEnd = i; break; }
          if (/[;:]/.test(tk.raw)) { oEnd = i; break; }
          if (tk.raw === ',' && inClause[i + 1]) { oEnd = i; break; }
        }
        // 从句开始 → 宾语到此为止（宾语从句单独算）
        if (inClause[i]) { oEnd = i; break; }
        if (tk.tag === 'conj' || tk.tag === 'sub') { oEnd = i; break; }
      }
      var picked = false;
      for (i = after; i < oEnd; i++) {
        var t2 = tokens[i];
        if (t2.kind === 'p') continue;
        if (t2.tag === 'prep' || t2.tag === 'adv') {
          // 状语
          if (t2.role == null) t2.role = 'ADV';
          continue;
        }
        if (t2.tag === 'art' || t2.tag === 'det' || t2.tag === 'poss' || t2.tag === 'adj' || t2.tag === 'num') {
          if (t2.role == null) t2.role = 'ATTR';
          continue;
        }
        if (t2.tag === 'pron' || t2.tag === 'n' || t2.tag === 'prop' || t2.tag === 'v-ing' || t2.tag === 'v-ed') {
          if (t2.role == null) {
            t2.role = copula ? 'P' : 'O';
            picked = true;
          }
        }
      }
      if (picked) {
        for (i = after; i < oEnd; i++) {
          if (tokens[i].role === 'O' || tokens[i].role === 'P') mainO.push(tokens[i].raw);
        }
      }
      // 宾语从句：主句只剩「主 + 谓」，从句整体充当宾语
      var objCl = null;
      clauses.forEach(function (c) { if (c.type === 'object' && c.from >= vIdx) objCl = c; });
      if (objCl && !picked) {
        for (i = objCl.from; i < Math.min(n, objCl.to); i++) {
          if (tokens[i].kind === 'p') continue;
          if (tokens[i].role == null || tokens[i].role === 'O' || tokens[i].role === 'INS') tokens[i].role = 'O';
          mainO.push(tokens[i].raw);
        }
      }
    }

    // 6. 剩余未标记的
    for (i = 0; i < n; i++) {
      if (tokens[i].role) continue;
      if (tokens[i].kind === 'p') { tokens[i].role = null; continue; }
      var tg = tokens[i].tag;
      if (tg === 'prep' || tg === 'adv') tokens[i].role = 'ADV';
      else if (tg === 'conj' || tg === 'sub') tokens[i].role = 'CONJ';
      else if (tg === 'art' || tg === 'det' || tg === 'poss' || tg === 'adj') tokens[i].role = 'ATTR';
      else if (tg === 'pron' || tg === 'n' || tg === 'prop' || tg === 'num') tokens[i].role = 'O';
      else tokens[i].role = 'INS';
    }

    // 7. 从句标注：把已识别的从句内部 token 的角色细化
    clauses.forEach(function (c) {
      var to = (c.to == null || c.to > n) ? n : c.to;
      for (var q = c.from; q < to; q++) {
        if (tokens[q] && !tokens[q].roleNote) tokens[q].roleNote = c.label;
      }
    });

    // 8. 被动语态
    var passive = false;
    if (vIdx >= 0) {
      for (i = vIdx; i < Math.min(n, vIdx + 3); i++) {
        if (/^(be|am|is|are|was|were|been|being)$/i.test(tokens[i].raw)) {
          for (var k = i + 1; k < Math.min(n, i + 3); k++) {
            if (/ed$|wn$|ne$|nt$/.test(tokens[k].low) && tokens[k].tag === 'v-ed' || IRREG[tokens[k].low]) { passive = true; break; }
          }
        }
      }
    }

    return {
      tokens: tokens,
      main: { S: mainS, V: mainV, O: mainO },
      clauses: clauses,
      copula: copula,
      passive: passive,
      notes: notes
    };
  }

  /* ================================================================ *
   * 六、中文直译（规则模板）
   * ================================================================ */
  var GLOSS = null;   // 由外部注入词典（可选）

  function setGloss(dict) { GLOSS = dict || null; }

  function glossWord(w) {
    var low = String(w || '').toLowerCase().replace(/[^a-z']/g, '');
    if (!low) return '';
    // 虚词 / 冠词不翻译
    if (ARTICLES[low]) return '';
    if (AUX[low] && !/^(be|have|do)$/.test(low)) return '';
    if (GLOSS) {
      if (GLOSS[low] && GLOSS[low].defs && GLOSS[low].defs[0]) return GLOSS[low].defs[0].split(/[；;，,（(]/)[0];
      // 词形还原
      var cands = [];
      if (/ies$/.test(low)) cands.push(low.slice(0, -3) + 'y');
      if (/es$/.test(low)) cands.push(low.slice(0, -2));
      if (/s$/.test(low)) cands.push(low.slice(0, -1));
      if (/ied$/.test(low)) cands.push(low.slice(0, -3) + 'y');
      if (/ed$/.test(low)) { cands.push(low.slice(0, -2)); cands.push(low.slice(0, -1)); }
      if (/ing$/.test(low)) { cands.push(low.slice(0, -3)); cands.push(low.slice(0, -3) + 'e'); }
      if (/ly$/.test(low)) cands.push(low.slice(0, -2));
      for (var i = 0; i < cands.length; i++) {
        if (GLOSS[cands[i]] && GLOSS[cands[i]].defs && GLOSS[cands[i]].defs[0]) {
          return GLOSS[cands[i]].defs[0].split(/[；;，,（(]/)[0];
        }
      }
    }
    if (PRON_SUBJ[low]) return PRON_SUBJ[low];
    if (PRON_OBJ[low]) return PRON_OBJ[low];
    if (POSS[low]) return POSS[low];
    return '';
  }

  /** 把整句翻成「词对词」的中文骨架 */
  function roughTranslate(tokens) {
    var out = [];
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (t.kind === 'p') {
        if (/^[,;]$/.test(t.raw)) out.push('，');
        else if (/^[.!?]$/.test(t.raw)) out.push('。');
        continue;
      }
      var g = glossWord(t.raw);
      if (g) out.push(g);
      else if (!ARTICLES[t.low] && t.tag !== 'prep' && t.tag !== 'aux' && !/^(that|which|who|whom|whose|to|of)$/i.test(t.low)) out.push(t.raw);
    }
    var s = out.join('');
    return s.replace(/，+/g, '，').replace(/。+/g, '。');
  }

  /* ================================================================ *
   * 七、对外接口
   * ================================================================ */
  function analyze(sentence) {
    var tokens = tokenize(sentence || '');
    var res = analyzeTokens(tokens);
    res.sentence = sentence || '';
    res.mainText = {
      S: res.main.S.join(' '),
      V: res.main.V.join(' '),
      O: res.main.O.join(' ')
    };
    // 主干中文：只取核心词（名词/动词），跳过修饰成分
    function core(roleKeys) {
      var out = [];
      res.tokens.forEach(function (t) {
        if (t.kind === 'p') return;
        if (roleKeys.indexOf(t.role) < 0) return;
        if (!(t.tag === 'n' || t.tag === 'prop' || t.tag === 'pron' || t.tag === 'v' ||
              t.tag === 'v-ing' || t.tag === 'v-ed' || t.tag === 'adj' || t.tag === 'num')) return;
        var g = glossWord(t.raw);
        if (g) out.push(g);
      });
      return out;
    }
    var sZh = core(['S']).join('');
    var vZh = core(['V']).join('');
    var oZh = core(['O', 'P']).join('');
    var spineZh = [sZh, vZh, oZh].filter(Boolean).join('　');
    res.spine = {
      en: [res.mainText.S, res.mainText.V, res.mainText.O].filter(Boolean).join(' '),
      zh: spineZh || '（核心词不在词库中，见下方逐词释义）'
    };
    res.rough = roughTranslate(tokens);
    res.structure = describeStructure(res);
    return res;
  }

  /** 生成「主谓宾」结构描述 */
  function describeStructure(res) {
    var parts = [];
    if (res.main.S.length) parts.push('主语');
    if (res.main.V.length) parts.push('谓语');
    if (res.main.O.length) parts.push(res.copula ? '表语' : '宾语');
    var base = parts.join(' + ');
    if (!base) return '未能识别出完整的主谓结构（可能是省略句或从句片段）';
    var extra = [];
    if (res.passive) extra.push('被动语态');
    if (res.clauses.length) {
      var labs = [];
      res.clauses.forEach(function (c) { if (labs.indexOf(c.label) < 0) labs.push(c.label); });
      extra.push('含' + labs.join('、'));
    }
    var hasAdv = false, hasAttr = false;
    res.tokens.forEach(function (t) {
      if (t.role === 'ADV') hasAdv = true;
      if (t.role === 'ATTR') hasAttr = true;
    });
    if (hasAttr) extra.push('带定语');
    if (hasAdv) extra.push('带状语');
    return base + (extra.length ? '（' + extra.join('，') + '）' : '');
  }

  return {
    ROLE: ROLE,
    tokenize: tokenize,
    splitSentences: splitSentences,
    analyze: analyze,
    setGloss: setGloss,
    glossWord: glossWord,
    tagToken: tagToken
  };
});
