# 设计文档

## 唯一入口

- `GDD.md`：唯一玩法设计真理源。
- `data/vertical-slice-v0/*.json`：唯一数值来源。
- `engineering/PROJECT-TASK-BOARD.md`：只记录当前模块和下一步。
- `engineering/architecture.md`：代码依赖边界。
- `engineering/cocos-client-setup.md`：Cocos / 微信联调。
- `ui/art-direction.md` 与 `ui/assets/`：视觉和资产说明，不写玩法规则。
- `../archive/`：已冻结的历史设计文档，只读、不维护。

## 维护规则

1. 新会话只读根目录 `AGENTS.md` 和项目看板；需要玩法背景时读 `GDD.md`。
2. 不再拆分 GDD、Feature、逐屏 UI 合同和 Schema 说明，避免同一规则多处修改。
3. 数值不进 GDD；接口形状不进 GDD；历史与任务流水查 Git。
4. 文档与代码冲突时先确认是设计变更还是实现偏差，再只改权威位置。
5. 想让某份文档失效，就搬到 `../archive/` 并在那里留一行原因，不要留半新半旧的副本。
