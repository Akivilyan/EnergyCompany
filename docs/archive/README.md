# 历史设计文档（冻结）

这里的文件已**不再维护**，也不参与实现。保留它们只为追溯当时的决策过程。

| 目录 | 原位置 | 冻结原因 |
|------|--------|----------|
| `design-gdd/` | `docs/design/gdd/` | 14 篇拆分的 GDD 子篇章，已被单篇 `docs/design/GDD.md` 取代 |
| `design-features/` | `docs/design/features/` | 13 篇功能说明，规则已收敛进 GDD 与 `src/sim/` |
| `design-ui-contracts/` | `docs/design/ui/` | 逐屏 UI 合同，描述的是旧壳层与未实现页面 |
| `design-planning/` | `docs/design/engineering/` | 七切片开发策略与旧playtest计划，已被项目看板取代 |

## 规则

1. **不要**在这里新增或修改内容。
2. 玩法规则只写 `docs/design/GDD.md`；数值只写 `docs/design/data/vertical-slice-v0/*.json`；当前进度只写 `docs/design/engineering/PROJECT-TASK-BOARD.md`。
3. 如果这里的某条记录又有用了，把结论搬回上面三个权威位置，而不是把文件搬回去。
