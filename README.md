# Energy Company

微信小游戏项目：Cocos Creator 3.8.8 + TypeScript。`src/sim/` 是纯 TypeScript 规则真理源，`client/cocos/` 是唯一正式客户端。

## 当前状态

- 单局已完整可玩：I 级单城开局 → 建设 → 完工并网 → 公司升级 → 科技研发 → 区域电网 → 三固定灾害 → 胜利或破产 → 重新开始，共 36 个游戏月。
- 内容规模：1 个区域、3 座城市（各有一张插画场景）、风电/光伏/火电、5 个科技节点。
- 规则测试、类型检查、依赖边界检查、Cocos web-mobile 构建均通过。

当前模块与下一步见 `docs/design/engineering/PROJECT-TASK-BOARD.md`。

## 新会话入口

1. `AGENTS.md`
2. `docs/design/engineering/PROJECT-TASK-BOARD.md`

需要玩法背景时读 `docs/design/GDD.md`；需要改数值时读 `docs/design/data/vertical-slice-v0/`。其余文档按需读取。

## 常用命令

```bash
npm install
npm test
npm run build
npm run lint:boundaries
npm run build:client        # 同步配置/素材并打包 sim 逻辑给 Cocos
npm run tool:cocos          # 打开 Cocos 工程
npx tsx scripts/balance/simulate.ts   # 36 月数值模拟
```

## 代码结构

| 路径 | 说明 |
|------|------|
| `src/sim/` | 纯 TS 规则、结算与序列化 |
| `src/modules/` | 玩家动作编排与只读业务快照 |
| `src/app/` | 最小装配、客户端挂载、存档与生命周期 |
| `src/infra/` | 存档、生命周期、广告等平台端口 |
| `client/cocos/` | Cocos 工程：场景、视图组件与素材 |
| `docs/design/` | GDD、数值 JSON、工程说明与美术资产 |
| `docs/archive/` | 已冻结的历史设计文档，只读 |
