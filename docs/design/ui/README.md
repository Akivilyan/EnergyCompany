# UI 与资产

`docs/design/ui/` 只放两样东西：视觉方向说明和生成的设计素材。**不放玩法规则，也不放逐屏 UI 合同。**

## 现存内容

| 路径 | 说明 |
|------|------|
| `art-direction.md` | 美术方向、色彩、贴图与资产拆分约定 |
| `assets/` | 图标、建筑母图与缩略图、场景插画；`scripts/sync-client-assets.mjs` 从这里同步进客户端 |
| `concepts/` | 早期视觉探索稿，仅供参考 |
| `../prototypes/city-first-wind-v1/` | 城市建设位的浏览器设计原型，历史证据，不再扩展 |

## 规则

1. 加新素材：放进 `assets/` 对应目录，并在 `scripts/sync-client-assets.mjs` 里登记目标文件名。
2. 不新写逐屏 UI 合同。页面上"玩家看到什么、能做什么"写在 `../GDD.md` 第 6 节。
3. 旧的逐屏合同已归档到 `../../archive/design-ui-contracts/`，不要搬回来。
