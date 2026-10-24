import { Color, Node } from "cc";
import type { FacilityId, SpriteCatalog } from "./PlayableAssets";
import { disasterCopy } from "./disasterCopy";
import { BLUE_TEXT, MUTED_TEXT, signed, UiFactory, WHITE } from "./UiFactory";

export interface OverlayVisibility {
  receipt: boolean;
  toast: boolean;
  settling: boolean;
  levelUp: boolean;
}

export interface OverlaysOptions {
  node: Node;
  sprites: SpriteCatalog;
  eventsScreen: any;
  runResultScreen: any;
  refresh: () => void;
  openCompany: () => void;
  restartRun: () => void;
}

export class Overlays extends UiFactory {
  private readonly refresh: () => void;
  private readonly openCompany: () => void;
  private readonly eventsScreen: any;
  private readonly runResultScreen: any;
  private readonly restartRun: () => void;
  private receipt: any = null;
  private levelUpDetail: any = null;
  private toast = "";
  private settling = false;

  constructor(options: OverlaysOptions) {
    super(options.node, options.sprites);
    this.refresh = options.refresh;
    this.openCompany = options.openCompany;
    this.eventsScreen = options.eventsScreen;
    this.runResultScreen = options.runResultScreen;
    this.restartRun = options.restartRun;
  }

  setToast(message: string): void {
    this.toast = message;
  }

  clearToast(): void {
    this.toast = "";
  }

  clearReceipt(): void {
    this.receipt = null;
  }

  setReceipt(detail: any): void {
    this.receipt = detail;
  }

  setLevelUpDetail(detail: any): void {
    this.levelUpDetail = detail;
  }

  setSettling(settling: boolean): void {
    this.settling = settling;
  }

  isSettling(): boolean {
    return this.settling;
  }

  hasReceipt(): boolean {
    return this.receipt !== null;
  }

  hasPendingDisasterModal(): boolean {
    return Boolean(this.eventsScreen?.getPendingFullscreenModal?.());
  }

  render(width: number, height: number, visibility: OverlayVisibility): void {
    if (visibility.receipt && this.receipt) this.drawMonthReceipt(this.receipt, width, height);
    const result = this.runResultScreen?.getSnapshot?.();
    if (result) {
      this.drawRunResult(result, width, height);
      return;
    }
    const disasterModal = this.eventsScreen?.getPendingFullscreenModal?.();
    if (disasterModal) this.drawDisasterModal(disasterModal, width, height);
    if (visibility.toast && this.toast) this.drawToast(this.toast, width, height);
    if (visibility.settling && this.settling) this.drawSettlingOverlay(width, height);
    if (visibility.levelUp && this.levelUpDetail) this.drawLevelUpModal(this.levelUpDetail, width, height);
  }

  private drawLevelUpModal(detail: any, width: number, height: number): void {
    const blocker = this.layer("CompanyLevelUpBlocker", this.node, width, height, 0, 0);
    this.paintRect(blocker, 0, 0, width, height, new Color(20, 63, 94, 128));
    this.makeHitTarget(blocker, () => {
      this.levelUpDetail = null;
      this.refresh();
    });

    const modal = this.layer("CompanyLevelUpModal", this.node, width - 32, 430, 0, 8);
    this.paintRounded(modal, 0, 0, width - 32, 430, 28, new Color(246, 252, 255, 255), new Color(134, 239, 226, 255), 3);
    this.addSprite(modal, this.sprites.companyExp, 0, 163, 48, 48);
    this.addLabel(modal, "公司升级", 0, 119, width - 70, 38, 27, BLUE_TEXT, true);
    this.addLabel(modal, `${this.levelRoman(detail.growth.levelBefore)}  →  ${this.levelRoman(detail.growth.levelAfter)}`, 0, 78, width - 80, 36, 27, new Color(119, 71, 177, 255), true);
    this.paintRounded(modal, 0, 23, width - 74, 74, 17, new Color(239, 244, 252, 255));
    this.addLabel(modal, "为何升级", 0, 41, width - 76, 24, 16, MUTED_TEXT, false, 0);
    this.addLabel(modal, `M9 EXP ${detail.growth.expBefore} → ${detail.growth.expAfter} · 达到门槛 ${detail.growth.reachedThreshold}`, 0, 10, width - 76, 26, 16, BLUE_TEXT, false, 0);
    this.addLabel(modal, "本次解锁", 0, -35, width - 76, 26, 18, BLUE_TEXT, false, 0);
    const reachedRegionalLevel = detail.growth.levelAfter >= 3 && detail.growth.levelBefore < 3;
    this.addLabel(modal, reachedRegionalLevel ? "✓ 区域电网研发节点" : "✓ 科技研发入口", 0, -70, width - 76, 25, 17, new Color(18, 112, 105, 255), false, 0);
    this.addLabel(modal, reachedRegionalLevel ? "✓ 点亮后开放区域地图与区内建线" : "✓ 起始省新增 2 座可经营城市", 0, -103, width - 76, 25, 16, BLUE_TEXT, false, 0);
    this.makeTextButton(modal, "等级不会回落 · 详情见公司页 →", 0, -140, width - 72, 26, new Color(232, 242, 248, 0), new Color(119, 71, 177, 255), () => {
      this.levelUpDetail = null;
      this.openCompany();
      console.warn("[PLAYABLE-CORE-02] level-up acknowledged and company opened");
    }, 15);
    this.makePrimaryButton(modal, "继续经营", 0, -184, width - 74, 58, true, () => {
      this.levelUpDetail = null;
      this.refresh();
    });
  }

  private drawRunResult(result: any, width: number, height: number): void {
    const victory = result.runResult === "victory";
    const blocker = this.layer("RunResultBlocker", this.node, width, height, 0, 0);
    this.paintRect(blocker, 0, 0, width, height, new Color(10, 46, 70, 188));
    this.makeHitTarget(blocker, () => {});

    const cardWidth = width - 48;
    const cardHeight = 412;
    const card = this.layer("RunResult", this.node, cardWidth, cardHeight, 0, 10);
    this.glassPanel(card, cardWidth, cardHeight, 26, 250);
    const top = cardHeight / 2;

    this.addSprite(card, victory ? this.sprites.complete : this.sprites.warning, 0, top - 56, 56, 56);
    this.addLabel(card, victory ? "经营达成" : "资金断裂", 0, top - 118, cardWidth - 48, 34, 24, victory ? new Color(18, 112, 105, 255) : new Color(168, 54, 34, 255), true);
    this.addLabel(
      card,
      victory ? "终局风暴已过，公司撑到了最后一个月。" : "连续两个月月末资金为负，公司被迫停摆。",
      0,
      top - 156,
      cardWidth - 56,
      40,
      14,
      MUTED_TEXT,
      true
    );

    const panel = this.paintRounded(card, 0, top - 234, cardWidth - 40, 118, 18, new Color(238, 248, 252, 250), new Color(203, 230, 241, 255), 1.2);
    const cellWidth = (cardWidth - 60) / 2;
    const cells: Array<[string, string]> = [
      ["坚持月份", `${result.month} 月`],
      ["期末资金", `${result.funds}`],
      ["公司等级", this.levelRoman(result.companyLevel)],
      ["总供能率", `${Math.round(result.supplyRatio * 100)}%`]
    ];
    cells.forEach(([label, value], index) => {
      const x = index % 2 === 0 ? -cellWidth / 2 - 2 : cellWidth / 2 + 2;
      const y = index < 2 ? 30 : -30;
      this.addLabel(panel, label, x, y + 12, cellWidth - 8, 18, 12, MUTED_TEXT, true);
      this.addLabel(panel, value, x, y - 8, cellWidth - 8, 24, 17, BLUE_TEXT, true);
    });

    const grade = result.supplyRatio >= 0.85 ? "A · 城市满负荷" : result.supplyRatio >= 0.6 ? "B · 基本够用" : result.supplyRatio >= 0.35 ? "C · 缺口明显" : "D · 勉强维持";
    this.addLabel(card, `经历灾害 ${result.disastersTriggeredCount} 次 · 供给评级 ${grade}`, 0, top - 312, cardWidth - 52, 22, 13, MUTED_TEXT, true);
    this.makePrimaryButton(card, "重新开始", 0, -cardHeight / 2 + 44, cardWidth - 44, 56, true, () => {
      this.restartRun();
    });
  }

  private drawDisasterModal(modal: any, width: number, height: number): void {
    const entry = modal.entry;
    const copy = disasterCopy(entry.eventId);
    const blocker = this.layer("DisasterBlocker", this.node, width, height, 0, 0);
    this.paintRect(blocker, 0, 0, width, height, new Color(14, 52, 78, 150));
    this.makeHitTarget(blocker, () => {});

    const cardWidth = width - 44;
    const cardHeight = 420;
    const card = this.layer("DisasterModal", this.node, cardWidth, cardHeight, 0, 16);
    this.glassPanel(card, cardWidth, cardHeight, 26, 240);

    const top = cardHeight / 2;
    this.paintRounded(card, 0, top - 52, 84, 84, 42, new Color(255, 234, 228, 255), new Color(247, 168, 148, 255), 2);
    this.addSprite(card, this.sprites.warning, 0, top - 52, 48, 48);
    this.addLabel(card, copy.title, 0, top - 118, cardWidth - 48, 32, 24, new Color(168, 54, 34, 255), true);
    this.addLabel(card, copy.summary, 0, top - 154, cardWidth - 56, 40, 14, MUTED_TEXT, true);

    const incomePct = Math.round((entry.incomeMultNum / entry.incomeMultDen) * 100) - 100;
    const demandPct = Math.round((entry.demandMultNum / entry.demandMultDen) * 100) - 100;
    const rows: Array<[string, string]> = [
      ["立即扣款", `${entry.cashPenalty ?? 0} 资金`],
      ["影响月数", `${entry.monthsRemaining ?? 0} 个月`],
      ["收入影响", `${incomePct}%`],
      ["需求冲击", `+${demandPct}%`]
    ];
    const panelHeight = 132;
    const panel = this.paintRounded(card, 0, top - 240, cardWidth - 40, panelHeight, 18, new Color(255, 246, 242, 250), new Color(250, 214, 200, 255), 1.5);
    const colWidth = (cardWidth - 60) / 2;
    const rowY = [34, -34];
    rows.forEach(([label, value], index) => {
      const x = index % 2 === 0 ? -colWidth / 2 - 2 : colWidth / 2 + 2;
      const y = rowY[Math.floor(index / 2)];
      this.addLabel(panel, label, x, y + 12, colWidth - 10, 18, 12, MUTED_TEXT, true);
      this.addLabel(panel, value, x, y - 8, colWidth - 10, 24, 16, new Color(158, 52, 32, 255), true);
    });

    this.addLabel(card, copy.advice, 0, top - 324, cardWidth - 52, 32, 13, BLUE_TEXT, true);
    this.makePrimaryButton(card, entry.isFinal ? "已知悉 · 进入恢复期" : "已知悉", 0, -cardHeight / 2 + 44, cardWidth - 44, 56, true, () => {
      this.eventsScreen?.acknowledgeNextPending?.();
      this.refresh();
    });
  }

  private drawMonthReceipt(detail: any, width: number, height: number): void {
    const completedResearch = detail.research.completed[0];
    const tierChange = detail.research.facilityTierChanges[0];
    const update = detail.projectUpdates[0];
    const y = height / 2 - 286;
    const cardWidth = width - 52;
    const cardHeight = 92;
    const receipt = this.layer("MonthReceipt", this.node, cardWidth, cardHeight, 0, y);
    this.glassPanel(receipt, cardWidth, cardHeight, 18, 220);

    this.paintRounded(receipt, -cardWidth / 2 + 4, 0, 4, cardHeight - 24, 2, new Color(56, 202, 226, 220));

    const title = completedResearch ? `第${detail.monthTo}月 · 科技完成` : `第${detail.monthTo}月`;
    this.addLabel(receipt, title, -cardWidth / 2 + 74, 26, 108, 24, 16, BLUE_TEXT, false);
    this.makeTextButton(receipt, "×", cardWidth / 2 - 24, 26, 36, 36, new Color(232, 242, 248, 0), MUTED_TEXT, () => {
      this.receipt = null;
      this.refresh();
    }, 20);

    let highlight: string;
    if (completedResearch) highlight = `${completedResearch.displayName} 已点亮`;
    else if (update) {
      highlight =
        update.state === "completed"
          ? `${this.facilityName(update.facilityId as FacilityId, update.tier)} 完工 · 本月并网`
          : `${this.facilityName(update.facilityId as FacilityId, update.tier)} 施工中 · 剩 ${update.monthsLeft} 月`;
    } else highlight = "本月经营稳定";
    this.addLabel(receipt, highlight, 0, 26, cardWidth - 120, 24, 16, new Color(18, 112, 105, 255), true);

    const statY = -18;
    const statWidth = (cardWidth - 28) / 3;
    const after = detail.after;
    this.addLabel(receipt, `资金 ${after.funds} (${signed(detail.delta.funds)})`, -statWidth, statY, statWidth, 22, 14, BLUE_TEXT, true);
    this.addLabel(receipt, `供能 ${after.effectiveSupplyMw}/${after.demandMw}`, 0, statY, statWidth, 22, 14, BLUE_TEXT, true);
    this.addLabel(receipt, `公司 EXP ${after.socialValue}`, statWidth, statY, statWidth, 22, 14, BLUE_TEXT, true);

    if (tierChange) {
      this.addLabel(
        receipt,
        `现有${this.facilityName(tierChange.facilityId as FacilityId)} ${this.levelRoman(tierChange.tierBefore)} → ${this.levelRoman(tierChange.tierAfter)}`,
        0,
        -46,
        cardWidth - 32,
        20,
        13,
        MUTED_TEXT,
        true
      );
    }
  }

  private drawToast(message: string, width: number, height: number): void {
    const y = -height / 2 + 112;
    const toast = this.layer("ActionToast", this.node, width - 60, 44, 0, y);
    this.paintRounded(toast, 0, 0, width - 60, 44, 22, new Color(24, 84, 116, 242), new Color(112, 234, 231, 200), 1);
    this.addLabel(toast, message, 0, 0, width - 80, 28, 15, WHITE, true);
  }

  private drawSettlingOverlay(width: number, height: number): void {
    const overlay = this.layer("MonthSettling", this.node, width, height, 0, 0);
    this.paintRect(overlay, 0, 0, width, height, new Color(211, 244, 252, 56));
    this.paintRounded(overlay, 0, 12, width - 76, 74, 20, new Color(238, 250, 254, 248), new Color(255, 255, 255, 255), 2);
    this.addLabel(overlay, "项目推进  →  供能重算  →  经营结算", 0, 20, width - 96, 28, 17, BLUE_TEXT, true);
    this.addLabel(overlay, "正在推进月份…", 0, -10, width - 96, 22, 14, MUTED_TEXT, true);
  }
}
