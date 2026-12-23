/* ==================================================================
 * 部署配置
 *
 * 分工原则：
 *   GitHub Pages  → 网页、小 JSON（题库索引/时间戳/词库）
 *   R2            → 只放大文件（17MB 题库、862MB 音频）
 *
 * GitHub Pages 有 CDN 且延迟低，小文件比 R2 快；
 * R2 更适合大文件和音频这类流量型资源。
 * ================================================================== */
(function () {
  'use strict';

  var R2_BASE = 'https://pub-bd72df2ad7f64b46ba95089231994156.r2.dev';

  function isLocal() {
    var h = location.hostname;
    return (h === '127.0.0.1' || h === 'localhost' || h === '0.0.0.0' || h === '');
  }

  window.CET_DEPLOY = {
    // R2 公开地址（大文件用）
    PUBLIC_BASE: R2_BASE,

    // 完整题库（17MB，只在练习页需要）
    get bankUrl() {
      return isLocal() ? 'data/bank.json' : R2_BASE + '/data/bank.json';
    },

    // 题库兜底地址：本地仓库没有 data/bank.json（如别人 clone / fork 后）时自动回退到这里
    bankFallbackUrl: R2_BASE + '/data/bank.json',

    // 轻量索引（16KB，首页专用）：走 GitHub Pages，同源最快
    get metaUrl() {
      return isLocal() ? 'data/bank-meta.json' : 'data/bank-meta.json';
    },

    // 听力时间戳（113KB）
    get timeUrl() {
      return isLocal() ? 'data/listening-time.json' : 'data/listening-time.json';
    },

    // 词库（185KB）
    get dictUrl() {
      return isLocal() ? 'data/cet4-dict.json' : 'data/cet4-dict.json';
    },

    // 音频基础地址
    get audioBase() {
      return R2_BASE + '/audio/';
    }
  };
})();
