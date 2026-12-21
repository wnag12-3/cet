/* ==================================================================
 * 部署配置
 *
 * 本地开发：文件不存在也没关系，页面自动用本地相对路径。
 * 线上部署：把 data/bank.json 指向 R2 的公开地址。
 *
 * 换 R2 域名或换托管时，只需要改这里的 PUBLIC_BASE。
 * ================================================================== */
(function () {
  'use strict';

  window.CET_DEPLOY = {
    // R2 公开访问地址（结尾不要加斜杠）
    PUBLIC_BASE: 'https://pub-bd72df2ad7f64b46ba95089231994156.r2.dev',

    // 题库地址：线上用 R2，本地开发自动回退到 data/bank.json
    get bankUrl() {
      // 本地 http://127.0.0.1 / localhost 时走本地文件，方便调试
      var h = location.hostname;
      var isLocal = (h === '127.0.0.1' || h === 'localhost' || h === '0.0.0.0' || h === '');
      if (isLocal) return 'data/bank.json';
      return this.PUBLIC_BASE + '/data/bank.json';
    },

    // 轻量索引（首页专用，约 16KB）
    // 首页只需要套数 / 标题，不需要 17MB 的完整题库
    get metaUrl() {
      var h = location.hostname;
      var isLocal = (h === '127.0.0.1' || h === 'localhost' || h === '0.0.0.0' || h === '');
      if (isLocal) return 'data/bank-meta.json';
      return this.PUBLIC_BASE + '/data/bank-meta.json';
    },

    // 音频基础地址（bank.json 里已经是完整 URL，这里备用）
    get audioBase() {
      return this.PUBLIC_BASE + '/audio/';
    }
  };
})();