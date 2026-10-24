import { resources, SpriteFrame } from "cc";

export type FacilityId = "wind" | "solar" | "thermal";

export interface SpriteCatalog {
  funds: SpriteFrame;
  energy: SpriteFrame;
  companyExp: SpriteFrame;
  calendar: SpriteFrame;
  turnIncome: SpriteFrame;
  build: SpriteFrame;
  confirm: SpriteFrame;
  techNormal: SpriteFrame;
  techSelected: SpriteFrame;
  techLocked: SpriteFrame;
  clean: SpriteFrame;
  needsImprovement: SpriteFrame;
  warning: SpriteFrame;
  complete: SpriteFrame;
  lock: SpriteFrame;
  upgrade: SpriteFrame;
  detail: SpriteFrame;
  instant: SpriteFrame;
  levelBadges: SpriteFrame[];
  windThumbnail: SpriteFrame;
  solarThumbnail: SpriteFrame;
  thermalThumbnail: SpriteFrame;
  windMaster: SpriteFrame;
  solarMaster: SpriteFrame;
  thermalMaster: SpriteFrame;
  sceneStart: SpriteFrame;
  sceneSolar: SpriteFrame | null;
  sceneWind: SpriteFrame | null;
}

function loadSpriteFrame(path: string): Promise<SpriteFrame> {
  return new Promise((resolve, reject) => {
    resources.load(`${path}/spriteFrame`, SpriteFrame, (loadError, asset) => {
      if (loadError || !asset) {
        reject(loadError ?? new Error(`sprite missing: ${path}`));
        return;
      }
      resolve(asset);
    });
  });
}

function loadOptionalSpriteFrame(path: string): Promise<SpriteFrame | null> {
  return loadSpriteFrame(path).catch(() => null);
}

export async function loadSpriteCatalog(): Promise<SpriteCatalog> {
  const [
    funds,
    energy,
    companyExp,
    calendar,
    turnIncome,
    build,
    confirm,
    techNormal,
    techSelected,
    techLocked,
    clean,
    needsImprovement,
    warning,
    complete,
    lock,
    upgrade,
    detail,
    instant,
    levelBadges,
    windThumbnail,
    solarThumbnail,
    thermalThumbnail,
    windMaster,
    solarMaster,
    thermalMaster,
    sceneStart,
    sceneSolar,
    sceneWind
  ] = await Promise.all([
    loadSpriteFrame("art/icons/funds"),
    loadSpriteFrame("art/icons/energy"),
    loadSpriteFrame("art/icons/company-exp"),
    loadSpriteFrame("art/icons/calendar"),
    loadSpriteFrame("art/icons/turn-income"),
    loadSpriteFrame("art/icons/build"),
    loadSpriteFrame("art/icons/confirm"),
    loadSpriteFrame("art/icons/tech-normal"),
    loadSpriteFrame("art/icons/tech-selected"),
    loadSpriteFrame("art/icons/tech-locked"),
    loadSpriteFrame("art/icons/clean"),
    loadSpriteFrame("art/icons/needs-improvement"),
    loadSpriteFrame("art/icons/warning"),
    loadSpriteFrame("art/icons/complete"),
    loadSpriteFrame("art/icons/lock"),
    loadSpriteFrame("art/icons/upgrade"),
    loadSpriteFrame("art/icons/detail"),
    loadSpriteFrame("art/icons/instant"),
    Promise.all([
      loadSpriteFrame("art/icons/level-1"),
      loadSpriteFrame("art/icons/level-2"),
      loadSpriteFrame("art/icons/level-3"),
      loadSpriteFrame("art/icons/level-4"),
      loadSpriteFrame("art/icons/level-5")
    ]),
    loadSpriteFrame("art/buildings/wind-thumbnail"),
    loadSpriteFrame("art/buildings/solar-thumbnail"),
    loadSpriteFrame("art/buildings/thermal-thumbnail"),
    loadSpriteFrame("art/buildings/wind-master"),
    loadSpriteFrame("art/buildings/solar-master"),
    loadSpriteFrame("art/buildings/thermal-master"),
    loadSpriteFrame("art/scenes/city-start"),
    loadOptionalSpriteFrame("art/scenes/city-solar"),
    loadOptionalSpriteFrame("art/scenes/city-wind")
  ]);
  return {
    funds,
    energy,
    companyExp,
    calendar,
    turnIncome,
    build,
    confirm,
    techNormal,
    techSelected,
    techLocked,
    clean,
    needsImprovement,
    warning,
    complete,
    lock,
    upgrade,
    detail,
    instant,
    levelBadges,
    windThumbnail,
    solarThumbnail,
    thermalThumbnail,
    windMaster,
    solarMaster,
    thermalMaster,
    sceneStart,
    sceneSolar,
    sceneWind
  };
}
