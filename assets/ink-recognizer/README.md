# 本地手写识别资源

本目录使用 [@startsi/vue-handwriting 0.1.2](https://www.npmjs.com/package/@startsi/vue-handwriting) 的原发布包（MIT，许可原件见 [LICENSE.txt](LICENSE.txt)）。其作者标注的底层模型来源为 [HanScribe](https://github.com/peterolson/hanscribe)（MIT）。许可与接口署名供来源核对，不代表上游对本次试验背书。

- `worker.js`、`core.wasm`、`hz.hzmodel`：原发布包中的推理 Worker、网络内核与 12,362 类权重，不改变网络计算或权重。`core.wasm` 在本目录根。
- `hanscribe-core.js`：从发布包提取的原手写板采集、超时/撤销和候选结果逻辑，仅移除界面框架与远程默认模型地址。使用同源模型文件，不发送手写笔迹到远程识别服务。
- 需要同源 HTTP 提供资源；直接双击 file: 打开页面不保证可加载 Worker/模块。
- `handwriting-adapter.js` 是先前未交付的旧试验，页面没有加载，不属于可用识别入口。

独立试验页在 [tools/ink-handwriting.html](../tools/ink-handwriting.html)。用户先写一个或多个字，待候选出现后点选；原笔画与成字轮廓分开对照。成字使用已有字体资源，缺字使用后备字体，不是由手写笔势合成的字。模型或字体缺失时保留笔迹并显示错误；识别结果与来源见界面说明。未声称识别准确率，未接入正式学习页批注。
