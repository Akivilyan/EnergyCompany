import { Color, Graphics, Node, Sprite, SpriteFrame, UITransform } from "cc";
import type { FacilityId, SpriteCatalog } from "./PlayableAssets";
import { BLUE_TEXT, CYAN, MUTED_TEXT, signed, UiFactory, WHITE } from "./UiFactory";

type SheetMode = "closed" | "choose" | "detail";

interface SlotLayout {
  id: string;
  x: number;
  y: number;
  scale: number;
}

/**
 * 建设位落在底图下半部的三级台地上：第一排三个在上层台地，第二排两个在左侧中台地，
 * 最后两个落在右侧下台地。位置是按底图实际草地范围量的，换底图就要重新量一遍。
 * 顺序按"先上层、后下层"排，这样 3 / 4 / 7 座城市取前 N 个位时形状都还是完整的。
 */
const SLOT_LAYOUT: SlotLayout[] = [
  { id: "slot-1", x: -104, y: -116, scale: 1 },
  { id: "slot-2", x: -20, y: -148, scale: 1 },
  { id: "slot-3", x: 64, y: -120, scale: 1 },
  { id: "slot-4", x: -136, y: -204, scale: 1 },
  { id: "slot-5", x: -54, y: -224, scale: 1 },
  { id: "slot-6", x: 8, y: -292, scale: 1.02 },
  { id: "slot-7", x: 86, y: -256, scale: 1.02 }
];

/** 建设位的触控与绘制尺寸；比建筑小一圈，建好之后由建筑占据视觉重心。 */
const SLOT_SIZE = 96;

/** 顶部 HUD 的基准尺寸：一行四段胶囊，下面才是城市胶囊与工程队芯片。 */
const HUD_ROW_TOP = 8;
const HUD_CHIP_HEIGHT = 34;
const HUD_CHIP_WIDTH = 84;
const HUD_CHIP_GAP = 5;
const HUD_ROW_HEIGHT = HUD_ROW_TOP + HUD_CHIP_HEIGHT;
/** 城市胶囊那一行的中心线，工程队芯片与灾害芯片都以它为准往下排。 */
const HUD_SUBROW_Y = HUD_ROW_HEIGHT + 8 + 13;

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
  private detailSlotId: string | null = null;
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
    this.drawCityField(snapshot);
    this.drawHud(snapshot, width, height);
    this.drawDisasterStrip(snapshot, width, height);
    if (this.sheetMode === "choose") this.drawBuildSheet(snapshot, width, height);
    else if (this.sheetMode === "detail") this.drawFacilityDetail(snapshot, width, height);
    else {
      this.drawCityEntries(snapshot, width, height);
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

  private drawCitySelector(snapshot: any, width: number, height: number): void {
    const region = this.regionScreen.getSnapshot();
    const cities = region.cities.filter((city: any) => city.operable);
    const currentIndex = Math.max(0, cities.findIndex((city: any) => city.cityId === snapshot.cityId));
    const current = cities[currentIndex];
    const y = height / 2 - HUD_SUBROW_Y;

    // 公司等级做成独立小圆，别挤在城市名胶囊里，切换城市时箭头才有位置。
    const badgeRadius = 13;
    const badgeX = -width / 2 + 10 + badgeRadius;
    const badgeNode = this.layer("CityLevelBadge", this.node, badgeRadius * 2, badgeRadius * 2, badgeX, y);
    const badgeGraphics = badgeNode.addComponent(Graphics);
    badgeGraphics.fillColor = new Color(255, 255, 255, 242);
    badgeGraphics.circle(0, 0, badgeRadius);
    badgeGraphics.fill();
    badgeGraphics.strokeColor = new Color(255, 255, 255, 255);
    badgeGraphics.lineWidth = 1.6;
    badgeGraphics.circle(0, 0, badgeRadius - 0.8);
    badgeGraphics.stroke();
    const badgeFrame = this.sprites.levelBadges[Math.min(4, Math.max(0, (snapshot.companyLevel ?? 1) - 1))];
    if (badgeFrame) this.addSprite(badgeNode, badgeFrame, 0, 0, 18, 18);

    const selectorWidth = 132;
    const x = badgeX + badgeRadius + 6 + selectorWidth / 2;
    const selector = this.layer("CitySelector", this.node, selectorWidth, 26, x, y);
    this.glassPanel(selector, selectorWidth, 26, 13, 200);
    const multi = cities.length > 1;
    const name = this.cityDisplayName(snapshot.cityId, current?.displayName);
    this.addLabel(selector, name, 0, 0, multi ? selectorWidth - 52 : selectorWidth - 14, 22, 13, BLUE_TEXT, true);
    if (!multi) return;
    this.arrowButton(selector, "‹", -selectorWidth / 2 + 13, 0, () => {
      this.switchRelativeCity(cities, currentIndex, -1);
    });
    this.arrowButton(selector, "›", selectorWidth / 2 - 13, 0, () => {
      this.switchRelativeCity(cities, currentIndex, 1);
    });
  }

  private arrowButton(parent: Node, glyph: string, x: number, y: number, onTap: () => void): void {
    const node = this.layer("Arrow", parent, 26, 24, x, y);
    this.addLabel(node, glyph, 0, 0, 26, 24, 17, BLUE_TEXT, true);
    this.makeHitTarget(node, onTap);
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
    const chipW = HUD_CHIP_WIDTH;
    const chipH = HUD_CHIP_HEIGHT;
    const y = height / 2 - HUD_ROW_TOP - chipH / 2;
    const total = 4 * chipW + 3 * HUD_CHIP_GAP;
    // 略微超出屏幕宽度时自动压缩，避免 360 宽机型上贴边。
    const scale = Math.min(1, (width - 16) / total);
    const xs = [0, 1, 2, 3].map((index) => (-total / 2 + chipW / 2 + index * (chipW + HUD_CHIP_GAP)) * scale);
    const iconX = -chipW / 2 + 14;
    const textX = 8;

    const negative = snapshot.funds < 0;
    const fundsChip = this.hudChip(xs[0], y, chipW, chipH, negative, scale);
    this.addSprite(fundsChip, this.sprites.funds, iconX, 0, 20, 20);
    this.addLabel(fundsChip, `${snapshot.funds}`, textX, 0, chipW - 26, 22, 15, negative ? new Color(206, 62, 48, 255) : BLUE_TEXT, true);

    const incomeChip = this.hudChip(xs[1], y, chipW, chipH, false, scale);
    this.addSprite(incomeChip, this.sprites.turnIncome, iconX, 0, 20, 20);
    this.addLabel(incomeChip, `${signed(snapshot.recurringFundsDeltaEstimate)}/月`, textX, 0, chipW - 26, 22, 12, BLUE_TEXT, true);

    const monthChip = this.hudChip(xs[2], y, chipW, chipH, false, scale);
    this.addSprite(monthChip, this.sprites.calendar, iconX, 0, 20, 20);
    this.addLabel(monthChip, `${snapshot.month}月`, textX, 0, chipW - 26, 22, 14, BLUE_TEXT, true);

    // 供能芯片：底色按满足率从左往右填充，省掉一条单独的进度条
    const supplyChip = this.hudChip(xs[3], y, chipW, chipH, false, scale);
    const innerW = chipW - 6;
    const fillW = Math.max(0, Math.min(innerW, innerW * snapshot.supplyRatio));
    if (fillW > 2) {
      this.paintRounded(
        supplyChip,
        -innerW / 2 + fillW / 2,
        0,
        fillW,
        chipH - 6,
        (chipH - 6) / 2,
        snapshot.supplyRatio > 0.85 ? new Color(96, 214, 168, 200) : new Color(96, 206, 226, 176)
      );
    }
    this.addSprite(supplyChip, this.sprites.energy, iconX, 0, 20, 20);
    this.addLabel(
      supplyChip,
      `${snapshot.effectiveSupplyMw}/${snapshot.demandMw}`,
      textX,
      0,
      chipW - 26,
      22,
      12,
      BLUE_TEXT,
      true
    );
  }

  private hudChip(x: number, y: number, width: number, height: number, alert = false, scale = 1): Node {
    const node = this.layer("HudChip", this.node, width, height, x, y);
    if (scale !== 1) node.setScale(scale, scale, 1);
    this.glassPanel(node, width, height, height / 2, 210);
    if (alert) {
      this.paintRounded(node, 0, 0, width - 2, height - 2, (height - 2) / 2, new Color(236, 96, 78, 46), new Color(232, 104, 88, 200), 1.4);
    }
    return node;
  }

  // ---------- 灾害 ----------

  private drawDisasterStrip(snapshot: any, width: number, height: number): void {
    if (this.sheetMode !== "closed") return;
    const events = this.eventsScreen?.getSnapshot?.();
    if (!events) return;
    const active = events.active?.[0];
    const upcoming = events.upcoming?.find((item: any) => item.inWarningWindow);
    if (!active && !upcoming) return;

    const isActive = Boolean(active);
    const chipWidth = 108;
    const y = height / 2 - HUD_SUBROW_Y;
    const x = width / 2 - 10 - chipWidth / 2;
    const fill = isActive ? new Color(255, 214, 198, 246) : new Color(255, 238, 196, 246);
    const border = isActive ? new Color(238, 122, 92, 255) : new Color(242, 190, 92, 255);
    const textColor = isActive ? new Color(158, 52, 32, 255) : new Color(140, 96, 16, 255);
    const chip = this.layer("DisasterChip", this.node, chipWidth, 26, x, y);
    this.paintRounded(chip, 0, 0, chipWidth, 26, 13, fill, border, 1.5);
    this.addSprite(chip, this.sprites.warning, -chipWidth / 2 + 15, 0, 16, 16);
    this.addLabel(chip, this.disasterChipLabel(active ?? upcoming, isActive), 7, 0, chipWidth - 32, 20, 11, textColor, true);
  }

  private disasterChipLabel(entry: any, isActive: boolean): string {
    if (isActive) return `${this.disasterTitle(entry.eventId)} 剩${entry.monthsRemaining}月`;
    return `${this.disasterTitle(entry.eventId)} ${entry.monthsUntilTrigger}月后`;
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

    // 按 y 降序绘制：越靠下（y 越小）离镜头越近，后画才能正确压住上面一排。
    const ordered = SLOT_LAYOUT.slice(0, slotCount).sort((a, b) => b.y - a.y);
    ordered.forEach((slot) => {
      const content = occupied.get(slot.id);
      const highlightId = this.sheetMode === "detail" ? this.detailSlotId : this.selectedSlotId;
      const selected = this.sheetMode !== "closed" && highlightId === slot.id;
      const holder = this.layer(`BuildSlot-${slot.id}`, this.node, SLOT_SIZE, SLOT_SIZE, slot.x, slot.y);
      holder.setScale(slot.scale, slot.scale, 1);

      if (!content) {
        this.drawEmptyPlot(holder, selected, () => this.openBuildSheet(slot.id));
        return;
      }
      this.drawOccupiedSlot(holder, content, selected, () => this.openFacilityDetail(slot.id));
    });
  }

  private openFacilityDetail(slotId: string): void {
    if (this.isSettling()) return;
    this.detailSlotId = slotId;
    this.sheetMode = "detail";
    this.refresh();
  }

  private drawEmptyPlot(holder: Node, selected: boolean, onTap: () => void): void {
    // 地块画成等轴测平行四边形，才像"贴在地上的空地"，圆形或圆角矩形都会显得浮起来。
    const halfW = 30;
    const halfH = 18;
    const skew = 8;
    const centerY = -8;
    const quad: Array<[number, number]> = [
      [-halfW + skew, centerY + halfH],
      [halfW + skew, centerY + halfH],
      [halfW - skew, centerY - halfH],
      [-halfW - skew, centerY - halfH]
    ];

    const plate = this.layer("PlotPlate", holder, SLOT_SIZE, SLOT_SIZE, 0, 0);
    const g = plate.addComponent(Graphics);
    g.fillColor = selected ? new Color(198, 244, 252, 104) : new Color(228, 250, 234, 44);
    g.moveTo(quad[0][0], quad[0][1]);
    for (let i = 1; i < quad.length; i += 1) g.lineTo(quad[i][0], quad[i][1]);
    g.close();
    g.fill();
    g.lineWidth = 1.8;
    g.strokeColor = selected ? new Color(24, 196, 226, 255) : new Color(255, 255, 255, 232);
    this.strokeDashedPath(g, quad, 5.5, 4);
    g.stroke();

    const badgeRadius = 11;
    const badge = this.layer("PlotPlus", holder, badgeRadius * 2, badgeRadius * 2, 0, centerY);
    const b = badge.addComponent(Graphics);
    b.fillColor = selected ? new Color(22, 186, 220, 255) : new Color(255, 255, 255, 240);
    b.circle(0, 0, badgeRadius);
    b.fill();
    b.strokeColor = new Color(255, 255, 255, 210);
    b.lineWidth = 1.2;
    b.circle(0, 0, badgeRadius - 0.6);
    b.stroke();
    b.fillColor = selected ? new Color(255, 255, 255, 255) : new Color(38, 176, 210, 255);
    b.roundRect(-5, -1.7, 10, 3.4, 1.7);
    b.roundRect(-1.7, -5, 3.4, 10, 1.7);
    b.fill();
    this.makeHitTarget(holder, onTap);
  }

  /** 沿任意多边形边走虚线，用于等轴测地块轮廓。 */
  private strokeDashedPath(g: Graphics, points: Array<[number, number]>, dash: number, gap: number): void {
    for (let i = 0; i < points.length; i += 1) {
      const [x1, y1] = points[i];
      const [x2, y2] = points[(i + 1) % points.length];
      const length = Math.hypot(x2 - x1, y2 - y1);
      if (length < 0.01) continue;
      const ux = (x2 - x1) / length;
      const uy = (y2 - y1) / length;
      let travelled = 0;
      while (travelled < length) {
        const segment = Math.min(dash, length - travelled);
        g.moveTo(x1 + ux * travelled, y1 + uy * travelled);
        g.lineTo(x1 + ux * (travelled + segment), y1 + uy * (travelled + segment));
        travelled += dash + gap;
      }
    }
  }

  private drawOccupiedSlot(holder: Node, content: any, selected: boolean, onTap: () => void): void {
    const facilityId = content.facilityId as FacilityId;
    const baseY = -8;
    const size = this.buildingSize(facilityId);
    const shadowW = size.x * 0.42;

    const shadow = this.layer("GroundShadow", holder, 96, 34, 0, baseY);
    const s = shadow.addComponent(Graphics);
    s.fillColor = new Color(26, 84, 54, 74);
    s.ellipse(0, 0, shadowW, shadowW * 0.32);
    s.fill();

    // 素材是 512 见方的方图，底部有 8.6% 透明留白；按方图比例算落脚点，底部才刚好压在地块上。
    const frame = this.masterSprite(facilityId);
    const spriteNode = this.addSprite(holder, frame, 0, size.y * 0.414 + baseY, size.x, size.y);
    const sprite = spriteNode.getComponent(Sprite)!;
    if (content.kind === "project") sprite.color = new Color(255, 255, 255, 158);

    if (selected) {
      const glow = this.layer("SelectGlow", holder, 104, 64, 0, baseY);
      const gg = glow.addComponent(Graphics);
      gg.fillColor = new Color(56, 226, 246, 46);
      gg.ellipse(0, 0, 80, 28);
      gg.fill();
      gg.lineWidth = 3.2;
      gg.strokeColor = new Color(56, 226, 246, 255);
      gg.ellipse(0, 0, 80, 28);
      gg.stroke();
      gg.lineWidth = 1.4;
      gg.strokeColor = new Color(255, 255, 255, 220);
      gg.ellipse(0, 0, 72, 23);
      gg.stroke();
    }

    if (content.kind === "project") {
      const chip = this.paintRounded(holder, 0, baseY - 26, 74, 24, 12, new Color(255, 186, 61, 244));
      this.addSprite(chip, this.sprites.build, -23, 0, 17, 17);
      this.addLabel(chip, `${content.monthsRemaining}月`, 8, 0, 48, 20, 13, new Color(88, 53, 4, 255), true);
    } else if (content.tier > 1) {
      const chip = this.paintRounded(holder, 0, baseY - 26, 46, 21, 10, new Color(28, 150, 130, 240));
      this.addLabel(chip, this.levelRoman(content.tier), 0, 0, 42, 18, 12, WHITE, true);
    }
    this.makeHitTarget(holder, onTap);
  }

  private buildingSize(facilityId: FacilityId): { x: number; y: number } {
    // 方图等比缩放：风电细高、光伏铺开、火电最宽，靠各自素材内容比例自然区分。
    if (facilityId === "wind") return { x: 138, y: 138 };
    if (facilityId === "solar") return { x: 146, y: 146 };
    return { x: 134, y: 134 };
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

  private drawFacilityDetail(snapshot: any, width: number, height: number): void {
    const facility = snapshot.facilities.find((item: any) => item.slotId === this.detailSlotId);
    const project = snapshot.constructionProjects.find((item: any) => item.slotId === this.detailSlotId);
    if (!facility && !project) {
      this.sheetMode = "closed";
      return;
    }
    const source = facility ?? project;
    const facilityId = source.facilityId as FacilityId;
    const building = Boolean(project);

    const sheetHeight = 262;
    const centerY = -height / 2 + sheetHeight / 2 - 6;
    this.paintRect(this.node, 0, 0, width, height, new Color(12, 56, 86, 96));
    const sheetTop = centerY + sheetHeight / 2;
    const dismissHeight = Math.max(0, height / 2 - sheetTop);
    const dismiss = this.layer("FacilityDismiss", this.node, width, dismissHeight, 0, sheetTop + dismissHeight / 2);
    this.makeHitTarget(dismiss, () => {
      this.sheetMode = "closed";
      this.refresh();
    });

    const sheet = this.layer("FacilitySheet", this.node, width - 10, sheetHeight, 0, centerY);
    this.glassPanel(sheet, width - 10, sheetHeight, 28, 250);
    this.paintRounded(sheet, 0, sheetHeight / 2 - 12, 46, 5, 3, new Color(102, 170, 199, 150));
    this.makeTextButton(sheet, "×", width / 2 - 46, sheetHeight / 2 - 36, 38, 38, new Color(232, 242, 248, 0), MUTED_TEXT, () => {
      this.sheetMode = "closed";
      this.refresh();
    }, 22);

    const left = -width / 2 + 10;
    const thumb = this.paintRounded(sheet, left + 48, 66, 84, 84, 20, new Color(224, 243, 250, 240), new Color(255, 255, 255, 235), 1.5);
    this.addSprite(thumb, this.thumbnailSprite(facilityId), 0, 0, 74, 74);

    this.addLabel(sheet, this.facilityName(facilityId, source.tier), left + 112, 84, width - 190, 26, 20, BLUE_TEXT, false);
    const statusText = building ? "施工中" : source.isEco ? "生态供能中" : "运行中";
    const statusColor = building ? new Color(196, 130, 28, 255) : new Color(28, 154, 122, 255);
    this.addLabel(sheet, `● ${statusText}`, left + 116, 54, 150, 22, 13, statusColor, false);

    const cellWidth = (width - 56) / 2;
    const cellTint = building ? new Color(255, 243, 226, 250) : new Color(230, 246, 252, 250);
    const cells: Array<[string, string, SpriteFrame]> = building
      ? [
          ["剩余工期", `${project.monthsRemaining} 个月`, this.sprites.build],
          ["设施等级", this.levelRoman(source.tier), this.sprites.upgrade]
        ]
      : [
          ["产能", `${source.outputMw} MW`, this.sprites.energy],
          ["运维", `${source.monthlyOpex} / 月`, this.sprites.funds]
        ];
    cells.forEach(([label, value, icon], index) => {
      const x = index === 0 ? -cellWidth / 2 - 8 : cellWidth / 2 + 8;
      const cell = this.paintRounded(sheet, x, -12, cellWidth, 64, 18, cellTint);
      this.paintRounded(cell, -cellWidth / 2 + 26, 0, 30, 30, 10, new Color(255, 255, 255, 210));
      this.addSprite(cell, icon, -cellWidth / 2 + 26, 0, 19, 19);
      this.addLabel(cell, label, 22, 12, cellWidth - 56, 16, 11, MUTED_TEXT, false);
      this.addLabel(cell, value, 22, -11, cellWidth - 56, 22, 16, BLUE_TEXT, false);
    });

    this.makePrimaryButton(sheet, "知道了", 0, -sheetHeight / 2 + 40, width - 44, 52, true, () => {
      this.sheetMode = "closed";
      this.refresh();
    });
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

  // ---------- 底部与侧边入口 ----------

  private drawCityEntries(snapshot: any, width: number, height: number): void {
    const entries = this.entryModels(snapshot);
    const radius = 22;
    const x = width / 2 - 27;
    entries.forEach((entry, index) => {
      this.drawCircleButton(x, -32 - index * 60, radius, entry.fill, entry.icon, entry.short, entry.color, entry.onTap);
    });
    this.drawCapacityChip(snapshot, width, height);
    this.drawBuildButton(snapshot, width, height);
  }

  private drawCircleButton(
    x: number,
    y: number,
    radius: number,
    fill: Color,
    icon: SpriteFrame | null,
    label: string,
    color: Color,
    onTap: () => void
  ): void {
    const node = this.layer("CircleButton", this.node, radius * 2, radius * 2, x, y);
    const g = node.addComponent(Graphics);
    g.fillColor = new Color(12, 66, 96, 46);
    g.circle(0, -2, radius);
    g.fill();
    g.fillColor = fill;
    g.circle(0, 0, radius);
    g.fill();
    g.strokeColor = new Color(255, 255, 255, 240);
    g.lineWidth = 1.5;
    g.circle(0, 0, radius - 1);
    g.stroke();
    if (icon) this.addSprite(node, icon, 0, 6, 20, 20);
    this.addLabel(node, label, 0, icon ? -12 : 0, radius * 2 - 6, 14, icon ? 9 : 12, color, true);
    this.makeHitTarget(node, onTap);
  }

  private drawBuildButton(snapshot: any, width: number, height: number): void {
    const radius = 27;
    const x = -width / 2 + 10 + radius;
    const y = -height / 2 + 52;
    const node = this.layer("BuildButton", this.node, radius * 2, radius * 2, x, y);
    const g = node.addComponent(Graphics);
    g.fillColor = new Color(12, 66, 96, 52);
    g.circle(0, -2.5, radius);
    g.fill();
    g.fillColor = new Color(255, 252, 248, 250);
    g.circle(0, 0, radius);
    g.fill();
    g.strokeColor = new Color(255, 203, 122, 255);
    g.lineWidth = 2;
    g.circle(0, 0, radius - 1);
    g.stroke();
    this.addSprite(node, this.sprites.build, 0, 0, 26, 26);
    this.makeHitTarget(node, () => {
      const empty = SLOT_LAYOUT.find((slot) => this.cityScreen.getBuildChoice(slot.id).ok);
      if (!empty) {
        this.showToast("本城建设位已满");
        this.refresh();
        return;
      }
      this.openBuildSheet(empty.id);
    });
  }

  private entryModels(snapshot: any): Array<{
    label: string;
    short: string;
    icon: SpriteFrame | null;
    fill: Color;
    color: Color;
    onTap: () => void;
  }> {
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
        short: "公司",
        icon: this.sprites.companyExp,
        fill: new Color(255, 255, 255, 240),
        color: BLUE_TEXT,
        onTap: () => this.openCompany()
      },
      {
        label: techLabel,
        short: "科技",
        icon: technologyUnlocked ? this.sprites.techSelected : this.sprites.techLocked,
        fill: technologyUnlocked ? new Color(238, 252, 250, 246) : new Color(226, 233, 236, 232),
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
        short: "区域",
        icon: this.sprites.complete,
        fill: region.canOpen ? new Color(238, 252, 250, 246) : new Color(226, 233, 236, 232),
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

  private drawCapacityChip(snapshot: any, width: number, height: number): void {
    const text = `工程队 ${snapshot.globalConstructionQueueActive}/${snapshot.globalConstructionQueueMax} · 建设位 ${snapshot.buildSlotsOccupied}/${snapshot.buildSlotsMax}`;
    const chipWidth = 172;
    const chipHeight = 20;
    const x = -width / 2 + 10 + chipWidth / 2;
    const y = height / 2 - HUD_SUBROW_Y - 13 - 5 - chipHeight / 2;
    const chip = this.paintRounded(this.node, x, y, chipWidth, chipHeight, 10, new Color(255, 255, 255, 150));
    this.addLabel(chip, text, 0, 0, chipWidth - 8, 18, 11, MUTED_TEXT, true);
  }

  private drawNextMonthButton(width: number, height: number): void {
    const buttonWidth = 148;
    const buttonHeight = 50;
    const x = width / 2 - 10 - buttonWidth / 2;
    const y = -height / 2 + 52;
    const settling = this.isSettling();
    const node = this.layer("NextMonth", this.node, buttonWidth, buttonHeight, x, y);
    this.paintRounded(node, 0, -3, buttonWidth, buttonHeight, buttonHeight / 2, new Color(120, 74, 10, 90));
    this.paintRounded(
      node,
      0,
      0,
      buttonWidth,
      buttonHeight,
      buttonHeight / 2,
      settling ? new Color(226, 214, 190, 250) : new Color(255, 188, 62, 255),
      new Color(255, 219, 148, 255),
      1.6
    );
    this.addLabel(node, settling ? "结算中…" : "下一月", -10, 0, buttonWidth - 52, 28, 19, settling ? MUTED_TEXT : new Color(108, 66, 6, 255), true);
    this.addLabel(node, "→", buttonWidth / 2 - 26, 0, 28, 28, 20, settling ? MUTED_TEXT : new Color(108, 66, 6, 255), true);
    this.makeHitTarget(node, () => {
      if (!settling) this.advanceMonth();
    });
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
