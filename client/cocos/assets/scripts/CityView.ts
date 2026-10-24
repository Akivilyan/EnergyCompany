import { Color, Graphics, Node, Sprite, UITransform } from "cc";
import type { FacilityId, SpriteCatalog } from "./PlayableAssets";
import { BLUE_TEXT, CYAN, MUTED_TEXT, signed, UiFactory, WHITE } from "./UiFactory";

type SheetMode = "closed" | "choose";

interface SlotLayout {
  id: string;
  x: number;
  y: number;
  scale: number;
}

/**
 * 建设位固定在草坪台地上：前排更近、更大，后排更远、更小，
 * 模拟概念图里的高机位弱透视，避免设施像贴在 UI 上。
 */
const SLOT_LAYOUT: SlotLayout[] = [
  { id: "slot-1", x: -84, y: 34, scale: 0.86 },
  { id: "slot-2", x: 84, y: 34, scale: 0.86 },
  { id: "slot-3", x: -118, y: -62, scale: 0.98 },
  { id: "slot-4", x: 0, y: -56, scale: 0.98 },
  { id: "slot-5", x: 118, y: -62, scale: 0.98 },
  { id: "slot-6", x: -70, y: -152, scale: 1.08 },
  { id: "slot-7", x: 70, y: -152, scale: 1.08 }
];

export interface CityViewOptions {
  node: Node;
  sprites: SpriteCatalog;
  cityScreen: any;
  techScreen: any;
  regionScreen: any;
  eventsScreen: any;
  refresh: () => void;
  openCompany: () => void;
  openTech: () => void;
  openRegion: () => void;
  switchCity: (cityId: string) => void;
  showToast: (message: string) => void;
  clearToast: () => void;
  clearReceipt: () => void;
  setReceipt: (detail: any) => void;
  setLevelUpDetail: (detail: any) => void;
  setSettling: (settling: boolean) => void;
  isSettling: () => boolean;
  scheduleOnce: (callback: () => void, delaySeconds: number) => void;
}

export class CityView extends UiFactory {
  private cityScreen: any;
  private readonly techScreen: any;
  private readonly regionScreen: any;
  private readonly eventsScreen: any;
  private readonly refresh: () => void;
  private readonly openCompany: () => void;
  private readonly openTech: () => void;
  private readonly openRegion: () => void;
  private readonly switchCity: (cityId: string) => void;
  private readonly showToast: (message: string) => void;
  private readonly clearToast: () => void;
  private readonly clearReceipt: () => void;
  private readonly setReceipt: (detail: any) => void;
  private readonly setLevelUpDetail: (detail: any) => void;
  private readonly setSettling: (settling: boolean) => void;
  private readonly isSettling: () => boolean;
  private readonly scheduleOnce: (callback: () => void, delaySeconds: number) => void;
  private sheetMode: SheetMode = "closed";
  private receiptVisible = false;
  private selectedSlotId = "slot-5";
  private selectedFacilityId: FacilityId = "wind";

  constructor(options: CityViewOptions) {
    super(options.node, options.sprites);
    this.cityScreen = options.cityScreen;
    this.techScreen = options.techScreen;
    this.regionScreen = options.regionScreen;
    this.eventsScreen = options.eventsScreen;
    this.refresh = options.refresh;
    this.openCompany = options.openCompany;
    this.openTech = options.openTech;
    this.openRegion = options.openRegion;
    this.switchCity = options.switchCity;
    this.showToast = options.showToast;
    this.clearToast = options.clearToast;
    this.clearReceipt = options.clearReceipt;
    this.setReceipt = options.setReceipt;
    this.setLevelUpDetail = options.setLevelUpDetail;
    this.setSettling = options.setSettling;
    this.isSettling = options.isSettling;
    this.scheduleOnce = options.scheduleOnce;
  }

  getSnapshot(): any {
    return this.cityScreen.getSnapshot();
  }

  setCityScreen(cityScreen: any): void {
    this.cityScreen = cityScreen;
    this.sheetMode = "closed";
  }

  isSheetClosed(): boolean {
    return this.sheetMode === "closed";
  }

  render(snapshot: any, width: number, height: number): void {
    this.drawSceneBackdrop(snapshot, width, height);
    this.drawHud(snapshot, width, height);
    this.drawCityField(snapshot);
    this.drawDisasterStrip(snapshot, width);
    if (this.sheetMode !== "closed") this.drawBuildSheet(snapshot, width, height);
    else {
      this.drawCityEntries(snapshot, height);
      this.drawNextMonthButton(width, height);
    }
  }

  // ---------- 背景 ----------

  private drawSceneBackdrop(snapshot: any, width: number, height: number): void {
    const frame = this.sceneFrameFor(snapshot.cityId);
    if (frame) {
      const layer = this.layer("CityScene", this.node, width, height, 0, 0);
      const sprite = layer.addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      sprite.spriteFrame = frame;
      // cover：等比铺满，多余部分裁在屏幕外
      const source = frame.originalSize;
      const ratio = Math.max(width / source.width, height / source.height);
      layer.getComponent(UITransform)!.setContentSize(source.width * ratio, source.height * ratio);
    } else {
      const fallback = this.layer("CityScene", this.node, width, height, 0, 0);
      const g = fallback.addComponent(Graphics);
      g.fillColor = new Color(120, 205, 238, 255);
      g.rect(-width / 2, -height / 2, width, height);
      g.fill();
    }
    this.drawCitySelector(snapshot, width, height);
  }

  private sceneFrameFor(cityId: string): any {
    if (cityId === "CITY-MAP01-02" && this.sprites.sceneSolar) return this.sprites.sceneSolar;
    if (cityId === "CITY-MAP01-03" && this.sprites.sceneWind) return this.sprites.sceneWind;
    return this.sprites.sceneStart;
  }

  private drawCitySelector(snapshot: any, width: number, _height: number): void {
    const region = this.regionScreen.getSnapshot();
    const cities = region.cities.filter((city: any) => city.operable);
    const currentIndex = Math.max(0, cities.findIndex((city: any) => city.cityId === snapshot.cityId));
    const current = cities[currentIndex];
    const selectorWidth = Math.min(width - 120, 240);
    const y = 246;
    const selector = this.layer("CitySelector", this.node, selectorWidth, 44, 0, y);
    this.glassPanel(selector, selectorWidth, 40, 20, 238);
    const badge = this.sprites.levelBadges[Math.min(4, Math.max(0, (snapshot.companyLevel ?? 1) - 1))];
    if (badge) this.addSprite(selector, badge, -selectorWidth / 2 + 22, 0, 26, 26);
    const name = this.cityDisplayName(snapshot.cityId, current?.displayName);
    this.addLabel(
      selector,
      name,
      10,
      0,
      selectorWidth - (cities.length > 1 ? 96 : 42),
      28,
      17,
      BLUE_TEXT,
      true
    );
    if (cities.length <= 1) return;
    const arrowX = selectorWidth / 2 + 22;
    this.makeTextButton(this.node, "‹", -arrowX, y, 40, 40, new Color(255, 255, 255, 226), BLUE_TEXT, () => {
      this.switchRelativeCity(cities, currentIndex, -1);
    }, 24);
    this.makeTextButton(this.node, "›", arrowX, y, 40, 40, new Color(255, 255, 255, 226), BLUE_TEXT, () => {
      this.switchRelativeCity(cities, currentIndex, 1);
    }, 24);
  }

  private switchRelativeCity(cities: any[], currentIndex: number, offset: number): void {
    if (cities.length <= 1 || this.isSettling()) return;
    const nextIndex = (currentIndex + offset + cities.length) % cities.length;
    const next = cities[nextIndex];
    if (!next) return;
    this.sheetMode = "closed";
    this.clearToast();
    this.clearReceipt();
    this.switchCity(next.cityId);
  }

  private cityDisplayName(cityId: string, fallback?: string): string {
    if (cityId === "CITY-START") return "澄湾能源城";
    if (cityId === "CITY-MAP01-02") return "晴湾光伏城";
    if (cityId === "CITY-MAP01-03") return "青岚风电城";
    return fallback?.replace(/（.*）/, "") ?? cityId;
  }

  // ---------- HUD ----------

  private drawHud(snapshot: any, width: number, height: number): void {
    const hudWidth = width - 24;
    const hudHeight = 116;
    const hudY = height / 2 - 76;
    const hud = this.layer("CityTopHud", this.node, hudWidth, hudHeight, 0, hudY);
    this.glassPanel(hud, hudWidth, hudHeight, 22, 246);

    this.addStat(hud, this.sprites.funds, `${snapshot.funds}`, -hudWidth / 2 + 62, 28, 104, 22, snapshot.funds < 0);
    this.addStat(hud, this.sprites.turnIncome, `${signed(snapshot.recurringFundsDeltaEstimate)} / 月`, 4, 28, 110, 17);
    this.addStat(hud, this.sprites.calendar, `${snapshot.month}月`, hudWidth / 2 - 56, 28, 92, 20);

    this.paintRect(hud, 0, 6, hudWidth - 40, 1, new Color(52, 129, 168, 46));

    const barY = -30;
    this.addSprite(hud, this.sprites.energy, -hudWidth / 2 + 26, barY, 26, 26);
    this.addLabel(hud, "供能", -hudWidth / 2 + 62, barY, 40, 24, 15, MUTED_TEXT, true);
    const barX = -hudWidth / 2 + 96;
    const barWidth = hudWidth - 96 - 104;
    this.paintRounded(hud, barX + barWidth / 2, barY, barWidth, 22, 11, new Color(206, 226, 233, 255));
    const fillWidth = Math.max(0, Math.min(barWidth, barWidth * snapshot.supplyRatio));
    if (fillWidth > 2) {
      this.paintRounded(
        hud,
        barX + fillWidth / 2,
        barY,
        fillWidth,
        22,
        11,
        snapshot.supplyRatio > 0.85 ? new Color(52, 202, 146, 255) : new Color(38, 190, 214, 255)
      );
    }
    this.addLabel(hud, `${snapshot.effectiveSupplyMw} / ${snapshot.demandMw}`, barX + barWidth / 2, barY, barWidth, 22, 14, BLUE_TEXT, true);
    this.addSprite(hud, snapshot.cityFullyEcoSupply ? this.sprites.clean : this.sprites.needsImprovement, hudWidth / 2 - 30, barY, 30, 30);
  }

  // ---------- 灾害 ----------

  private drawDisasterStrip(snapshot: any, width: number): void {
    if (this.sheetMode !== "closed") return;
    const events = this.eventsScreen?.getSnapshot?.();
    if (!events) return;
    const active = events.active?.[0];
    const upcoming = events.upcoming?.find((item: any) => item.inWarningWindow);
    if (!active && !upcoming) return;

    const isActive = Boolean(active);
    const y = 202;
    const stripWidth = width - 44;
    const fill = isActive ? new Color(255, 226, 214, 246) : new Color(255, 244, 214, 246);
    const border = isActive ? new Color(238, 122, 92, 255) : new Color(242, 190, 92, 255);
    const textColor = isActive ? new Color(158, 52, 32, 255) : new Color(140, 96, 16, 255);
    const strip = this.layer("DisasterStrip", this.node, stripWidth, 34, 0, y);
    this.paintRounded(strip, 0, 0, stripWidth, 34, 17, fill, border, 1.5);
    this.addSprite(strip, this.sprites.warning, -stripWidth / 2 + 18, 0, 18, 18);

    const copy = this.disasterLabel(active ?? upcoming, isActive);
    this.addLabel(strip, copy, 6, 0, stripWidth - 40, 26, 12, textColor, true);
  }

  private disasterLabel(entry: any, isActive: boolean): string {
    if (isActive) {
      const incomePct = Math.round((entry.incomeMultNum / entry.incomeMultDen) * 100);
      const demandPct = Math.round((entry.demandMultNum / entry.demandMultDen) * 100);
      return `${this.disasterTitle(entry.eventId)} 剩${entry.monthsRemaining}月 · 收入${incomePct - 100}% · 需求+${demandPct - 100}%`;
    }
    return `${this.disasterTitle(entry.eventId)} ${entry.monthsUntilTrigger}个月后来袭 · 将损失${entry.adjustedCashPenalty}资金`;
  }

  private disasterTitle(eventId: string): string {
    if (eventId === "disaster_exam_1") return "寒潮";
    if (eventId === "disaster_exam_2") return "冰害";
    if (eventId === "disaster_exam_final") return "终局风暴";
    return "灾害";
  }

  setReceiptVisible(visible: boolean): void {
    this.receiptVisible = visible;
  }

  // ---------- 城市场地 ----------

  private drawCityField(snapshot: any): void {
    const occupied = new Map<string, any>();
    for (const facility of snapshot.facilities) occupied.set(facility.slotId, { ...facility, kind: "facility" });
    for (const project of snapshot.constructionProjects) occupied.set(project.slotId, { ...project, kind: "project" });

    const currentCity = this.regionScreen.getSnapshot().cities.find((city: any) => city.cityId === snapshot.cityId);
    const slotCount = Math.min(currentCity?.buildSlotCount ?? SLOT_LAYOUT.length, SLOT_LAYOUT.length);

    SLOT_LAYOUT.slice(0, slotCount).forEach((slot) => {
      const content = occupied.get(slot.id);
      const selected = this.sheetMode !== "closed" && this.selectedSlotId === slot.id;
      const holder = this.layer(`BuildSlot-${slot.id}`, this.node, 130, 130, slot.x, slot.y);
      holder.setScale(slot.scale, slot.scale, 1);

      if (!content) {
        this.drawEmptyPlot(holder, selected, () => this.openBuildSheet(slot.id));
        return;
      }
      this.drawOccupiedSlot(holder, content, selected, () => this.openBuildSheet(slot.id));
    });
  }

  private drawEmptyPlot(holder: Node, selected: boolean, onTap: () => void): void {
    const halo = this.layer("PlotHalo", holder, 96, 96, 0, -24);
    const h = halo.addComponent(Graphics);
    h.fillColor = selected ? new Color(255, 255, 255, 132) : new Color(255, 255, 255, 52);
    h.ellipse(0, 0, 64, 26);
    h.fill();

    const dashed = this.layer("PlotDash", holder, 96, 96, 0, -24);
    const d = dashed.addComponent(Graphics);
    d.lineWidth = 2;
    d.strokeColor = selected ? new Color(30, 208, 240, 255) : new Color(255, 255, 255, 168);
    const segments = 10;
    for (let i = 0; i < segments; i += 1) {
      const start = (i / segments) * Math.PI * 2;
      const end = start + (Math.PI * 2) / segments / 2.2;
      d.arc(0, 0, 32, start, end, false);
    }
    d.stroke();

    const plus = this.layer("PlotPlus", holder, 40, 40, 0, -22);
    const p = plus.addComponent(Graphics);
    p.fillColor = selected ? new Color(0, 158, 196, 255) : new Color(255, 255, 255, 225);
    p.roundRect(-10, -2.2, 20, 4.4, 2.2);
    p.roundRect(-2.2, -10, 4.4, 20, 2.2);
    p.fill();
    this.makeHitTarget(holder, onTap);
  }

  private drawOccupiedSlot(holder: Node, content: any, selected: boolean, onTap: () => void): void {
    const facilityId = content.facilityId as FacilityId;
    const shadow = this.layer("GroundShadow", holder, 96, 34, 0, -26);
    const s = shadow.addComponent(Graphics);
    s.fillColor = new Color(26, 84, 54, 58);
    s.ellipse(0, 0, 88, 28);
    s.fill();

    const size = this.buildingSize(facilityId);
    const frame = content.kind === "facility" ? this.masterSprite(facilityId) : this.thumbnailSprite(facilityId);
    const spriteNode = this.addSprite(holder, frame, 0, size.y / 2 - 26, size.x, size.y);
    const sprite = spriteNode.getComponent(Sprite)!;
    if (content.kind === "project") sprite.color = new Color(255, 255, 255, 140);

    if (selected) {
      const glow = this.layer("SelectGlow", holder, 100, 60, 0, -24);
      const gg = glow.addComponent(Graphics);
      gg.lineWidth = 3.5;
      gg.strokeColor = new Color(56, 226, 246, 255);
      gg.ellipse(0, 0, 86, 30);
      gg.stroke();
    }

    if (content.kind === "project") {
      const chip = this.paintRounded(holder, 0, -30, 74, 26, 13, new Color(255, 186, 61, 244));
      this.addSprite(chip, this.sprites.build, -23, 0, 18, 18);
      this.addLabel(chip, `${content.monthsRemaining}月`, 8, 0, 48, 20, 14, new Color(88, 53, 4, 255), true);
    } else if (content.tier > 1) {
      const chip = this.paintRounded(holder, 0, -30, 50, 22, 11, new Color(28, 150, 130, 240));
      this.addLabel(chip, this.levelRoman(content.tier), 0, 0, 44, 18, 13, WHITE, true);
    }
    this.makeHitTarget(holder, onTap);
  }

  private buildingSize(facilityId: FacilityId): { x: number; y: number } {
    if (facilityId === "wind") return { x: 94, y: 128 };
    if (facilityId === "solar") return { x: 116, y: 106 };
    return { x: 118, y: 100 };
  }

  private openBuildSheet(slotId: string): void {
    if (this.isSettling()) return;
    const choice = this.cityScreen.getBuildChoice(slotId);
    if (!choice.ok) {
      this.showToast("这个建设位当前不可用");
      this.refresh();
      return;
    }
    this.selectedSlotId = slotId;
    this.selectedFacilityId = (choice.value.candidates[0]?.facilityId ?? "wind") as FacilityId;
    this.sheetMode = "choose";
    this.clearReceipt();
    this.clearToast();
    this.refresh();
  }

  // ---------- 建设面板 ----------

  private drawBuildSheet(snapshot: any, width: number, height: number): void {
    const sheetHeight = 372;
    const centerY = -height / 2 + sheetHeight / 2 - 6;
    this.paintRect(this.node, 0, 0, width, height, new Color(12, 56, 86, 96));

    // 面板上方的天空区域也可点收起，不必只靠右上角 ×。
    const sheetTop = centerY + sheetHeight / 2;
    const dismissHeight = Math.max(0, height / 2 - sheetTop);
    const dismiss = this.layer("BuildSheetDismiss", this.node, width, dismissHeight, 0, sheetTop + dismissHeight / 2);
    this.makeHitTarget(dismiss, () => {
      this.sheetMode = "closed";
      this.refresh();
    });

    const sheet = this.layer("BottomContextSheet", this.node, width - 10, sheetHeight, 0, centerY);
    this.glassPanel(sheet, width - 10, sheetHeight, 28, 250);
    this.paintRounded(sheet, 0, sheetHeight / 2 - 12, 46, 5, 3, new Color(102, 170, 199, 150));

    const localTop = sheetHeight / 2;
    const choice = this.cityScreen.getBuildChoice(this.selectedSlotId);
    if (!choice.ok) return;
    const candidate = choice.value.candidates.find((item: any) => item.facilityId === this.selectedFacilityId);
    if (!candidate) return;

    this.addLabel(sheet, "选择能源设施", -width / 2 + 92, localTop - 38, 150, 28, 21, BLUE_TEXT, false);
    this.makeTextButton(sheet, "×", width / 2 - 44, localTop - 40, 42, 42, new Color(232, 242, 248, 255), BLUE_TEXT, () => {
      this.sheetMode = "closed";
      this.refresh();
    }, 22);

    choice.value.candidates.forEach((item: any, index: number) => {
      const facilityId = item.facilityId as FacilityId;
      const cardWidth = 102;
      const gap = 10;
      const totalWidth = choice.value.candidates.length * cardWidth + (choice.value.candidates.length - 1) * gap;
      const x = -totalWidth / 2 + cardWidth / 2 + index * (cardWidth + gap);
      const selected = facilityId === this.selectedFacilityId;
      const card = this.layer(`Candidate-${facilityId}`, sheet, cardWidth, 112, x, localTop - 118);
      this.paintRounded(
        card,
        0,
        0,
        cardWidth,
        110,
        18,
        selected ? new Color(226, 249, 253, 255) : new Color(252, 254, 255, 250),
        selected ? CYAN : new Color(178, 208, 222, 255),
        selected ? 3 : 1.5
      );
      this.addSprite(card, this.thumbnailSprite(facilityId), 0, 14, 66, 66);
      this.addLabel(card, this.facilityName(facilityId, item.tier), 0, -36, cardWidth - 10, 24, 16, BLUE_TEXT, true);
      this.makeHitTarget(card, () => {
        this.selectedFacilityId = facilityId;
        this.refresh();
      });
    });

    const detail = this.layer("SelectedFacilityDetail", sheet, width - 44, 86, 0, localTop - 226);
    this.paintRounded(detail, 0, 0, width - 44, 86, 18, new Color(232, 246, 250, 246));
    const detailWidth = (width - 60) / 2;
    this.addLabel(detail, `发电量 ${candidate.effectiveOutputMw} MW`, -detailWidth / 2, 20, detailWidth, 24, 16, BLUE_TEXT, true);
    this.addLabel(detail, `建设资金 ${candidate.buildCost}`, detailWidth / 2, 20, detailWidth, 24, 16, BLUE_TEXT, true);
    this.addLabel(detail, `工期 ${candidate.buildMonths} 月`, -detailWidth / 2, -18, detailWidth, 24, 15, MUTED_TEXT, true);
    this.addLabel(detail, `每月运维 ${candidate.monthlyOpex}`, detailWidth / 2, -18, detailWidth, 24, 15, MUTED_TEXT, true);

    const label = candidate.enabled
      ? `开工 · 扣 ${candidate.buildCost}`
      : this.disabledReason(candidate.disabledReasonKey, snapshot.funds, candidate.buildCost, choice.value.queueActive, choice.value.queueMax);
    this.makePrimaryButton(sheet, label, 0, -sheetHeight / 2 + 40, width - 44, 58, candidate.enabled, () => this.confirmBuild(candidate));
  }

  private confirmBuild(candidate: any): void {
    const result = this.cityScreen.queueConstruction(candidate.facilityId, candidate.tier, this.selectedSlotId);
    if (!result.ok || !result.value.result.ok) {
      this.showToast(this.buildFailureMessage(result, candidate));
      this.sheetMode = "choose";
      this.refresh();
      return;
    }
    this.sheetMode = "closed";
    this.showToast(`${this.facilityName(this.selectedFacilityId, candidate.tier)} 已开工 · ${candidate.buildMonths} 个月后并网`);
    this.refresh();
  }

  // ---------- 底部入口 ----------

  private drawCityEntries(snapshot: any, height: number): void {
    const y = -height / 2 + 172;
    const entries = this.entryModels(snapshot);
    const buttonWidth = 106;
    const gap = 8;
    const totalWidth = entries.length * buttonWidth + (entries.length - 1) * gap;
    entries.forEach((entry, index) => {
      const x = -totalWidth / 2 + buttonWidth / 2 + index * (buttonWidth + gap);
      this.makeTextButton(this.node, entry.label, x, y, buttonWidth, 46, entry.fill, entry.color, entry.onTap, 15);
    });
    this.drawCapacityChips(snapshot, height, y + 44);
  }

  private entryModels(snapshot: any): Array<{ label: string; fill: Color; color: Color; onTap: () => void }> {
    const technologyUnlocked = snapshot.companyLevel >= 2;
    const technology = this.techScreen.getSnapshot();
    const regionalTech = technology.technologies.find((item: any) => item.techId === "grid_regional");
    const techLabel = technology.activeResearch
      ? `科技 ${technology.activeResearch.monthsRemaining}月`
      : regionalTech?.status === "lit"
        ? "科技 · 完成"
        : "科技";

    const region = this.regionScreen.getSnapshot();
    const regionalLink = region.gridLinks.find((item: any) => item.linkType === "region");
    const regionLabel = regionalLink?.status === "finished"
      ? "区域 · 并网"
      : regionalLink?.status === "building"
        ? "区域 · 施工"
        : "区域";

    return [
      {
        label: "公司",
        fill: new Color(255, 255, 255, 238),
        color: BLUE_TEXT,
        onTap: () => this.openCompany()
      },
      {
        label: techLabel,
        fill: technologyUnlocked ? new Color(238, 252, 250, 244) : new Color(226, 233, 236, 230),
        color: technologyUnlocked ? new Color(18, 112, 105, 255) : MUTED_TEXT,
        onTap: () => {
          if (technologyUnlocked) this.openTech();
          else {
            this.showToast("公司达到 II 级后开放科技研发");
            this.refresh();
          }
        }
      },
      {
        label: regionLabel,
        fill: region.canOpen ? new Color(238, 252, 250, 244) : new Color(226, 233, 236, 230),
        color: region.canOpen ? new Color(18, 112, 105, 255) : MUTED_TEXT,
        onTap: () => {
          if (region.canOpen) this.openRegion();
          else {
            this.showToast(region.entryGate === "company_level_3" ? "公司达到 III 级后开放区域电网" : "请先在科技页点亮区域电网");
            this.refresh();
          }
        }
      }
    ];
  }

  private drawCapacityChips(snapshot: any, height: number, y: number): void {
    const text = `工程队 ${snapshot.globalConstructionQueueActive}/${snapshot.globalConstructionQueueMax} · 建设位 ${snapshot.buildSlotsOccupied}/${snapshot.buildSlotsMax}`;
    const chip = this.paintRounded(this.node, 0, y, 214, 26, 13, new Color(255, 255, 255, 200));
    this.addLabel(chip, text, 0, 0, 204, 22, 13, MUTED_TEXT, true);
  }

  private drawNextMonthButton(width: number, height: number): void {
    this.makePrimaryButton(this.node, this.isSettling() ? "结算中…" : "下一月  →", 0, -height / 2 + 46, width - 38, 58, !this.isSettling(), () => this.advanceMonth());
  }

  private advanceMonth(): void {
    if (this.isSettling()) return;
    this.setSettling(true);
    this.clearToast();
    this.clearReceipt();
    const result = this.cityScreen.advanceOneMonth();
    this.refresh();
    this.scheduleOnce(() => {
      this.setSettling(false);
      if (!result.ok) {
        this.showToast("月结失败，请重试");
      } else {
        this.setReceipt(result.value);
        if (result.value.growth.levelsGained > 0) this.setLevelUpDetail(result.value);
      }
      this.refresh();
    }, 0.3);
  }

  private disabledReason(reason: string | undefined, funds: number, cost: number, queueActive = 0, queueMax = 0): string {
    if (reason === "insufficient_funds") return `资金不足 · 还差 ${Math.max(0, cost - funds)}`;
    if (reason === "queue_full") return `工程队已满 · ${queueActive}/${queueMax}`;
    if (reason === "slot_occupied") return "本建设位已被占用";
    if (reason === "slots_full") return "本城建设位已满";
    return "结算中";
  }

  private buildFailureMessage(action: any, candidate: any): string {
    const result = action?.value?.result;
    if (result?.error === "insufficient_funds") {
      const snapshot = this.cityScreen.getSnapshot();
      return `资金不足 · 还差 ${Math.max(0, candidate.buildCost - (snapshot?.funds ?? 0))}`;
    }
    if (result?.error === "conflict_in_progress" && result.message === "global construction queue full") {
      return `工程队已满 · ${result.context?.queue_active ?? 3}/${result.context?.queue_max ?? 3}`;
    }
    if (result?.error === "conflict_in_progress" && result.message === "city build slots full") return "本城建设位已满";
    if (result?.error === "conflict_in_progress") return "该设施当前不能重复建设";
    if (result?.error === "not_unlocked") return "设施或科技尚未解锁";
    if (result?.error === "invalid_command_payload") return "本建设位当前不可用";
    return "建设失败，请稍后重试";
  }
}
