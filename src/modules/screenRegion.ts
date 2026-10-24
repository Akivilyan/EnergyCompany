import {
  getGridLinkBuildCost,
  getGridLinkLossMw,
  type GameState,
  type SettlementReport,
  type SimResult
} from "../sim/index.js";
import type { RunController } from "./runController.js";

export type ResourceKind = "wind" | "solar" | "fossil";
export type RecommendedBuildKind = "wind" | "solar" | "thermal";
export type OperatingPlanHint =
  | "close_supply_gap"
  | "local_renewables"
  | "thermal_bridge"
  | "slot_efficiency";
export type OperatingPressureTag =
  | "high_demand"
  | "supply_gap"
  | "low_slot_density"
  | "fossil_transition";
function getRecommendedBuilds(
  region: { fossil_energy?: boolean },
  regionCities: Array<{
    wind_resource?: string;
    solar_resource?: string;
    fossil_energy?: boolean;
  }>
): RecommendedBuildKind[] {
  const recommended: RecommendedBuildKind[] = [];
  if (regionCities.some((city) => city.wind_resource === "rich")) recommended.push("wind");
  if (regionCities.some((city) => city.solar_resource === "rich")) recommended.push("solar");
  if (region.fossil_energy || regionCities.some((city) => city.fossil_energy)) {
    recommended.push("thermal");
  }
  return recommended;
}

function getOperatingPressureTags(input: {
  totalDemandMw: number;
  supplyGapMw: number;
  totalBuildSlots: number;
  fossilEnergy: boolean;
}): OperatingPressureTag[] {
  const tags: OperatingPressureTag[] = [];
  if (input.totalDemandMw >= 1800) tags.push("high_demand");
  if (input.supplyGapMw > 0) tags.push("supply_gap");
  if (input.totalDemandMw > 0 && input.totalBuildSlots * 180 < input.totalDemandMw) {
    tags.push("low_slot_density");
  }
  if (input.fossilEnergy) tags.push("fossil_transition");
  return tags;
}

function getOperatingPlanHints(input: {
  recommendedBuilds: RecommendedBuildKind[];
  operatingPressureTags: OperatingPressureTag[];
  supplyGapMw: number;
  totalBuildSlots: number;
  totalDemandMw: number;
}): OperatingPlanHint[] {
  const hints: OperatingPlanHint[] = [];
  const hasBuild = (kind: RecommendedBuildKind) => input.recommendedBuilds.includes(kind);
  const hasPressure = (tag: OperatingPressureTag) => input.operatingPressureTags.includes(tag);

  if (input.supplyGapMw > 0 || hasPressure("supply_gap")) {
    hints.push("close_supply_gap");
  }
  if (hasBuild("wind") || hasBuild("solar")) {
    hints.push("local_renewables");
  }
  if (hasBuild("thermal")) {
    hints.push("thermal_bridge");
  }
  if (hasPressure("low_slot_density") || input.totalBuildSlots * 180 < input.totalDemandMw) {
    hints.push("slot_efficiency");
  }
  return hints;
}

export interface RegionCityItem {
  cityId: string;
  displayName: string;
  buildSlotCount: number;
  unlockCompanyLevel: number;
  unlocked: boolean;
  operable: boolean;
  demandMw: number;
  localSupplyMw: number;
  effectiveSupplyMw: number;
  netImportMw: number;
  supplyRatio: number;
}

export interface RegionGridLinkItem {
  linkId: string;
  fromCityId: string;
  toCityId: string;
  linkType: "region" | "trunk";
  status: "building" | "finished";
  monthsRemaining: number;
  lossMw: number;
  buildCost: number | null;
}

export interface RegionLinkCandidate {
  candidateId: string;
  fromCityId: string;
  toCityId: string;
  linkType: "region" | "trunk";
  cost: number;
  lossMw: number;
  unlocked: boolean;
  available: boolean;
  regionId: string | null;
  regionName: string;
  fromCityName: string;
  toCityName: string;
}

export interface ScreenRegionSnapshot {
  regionId: string;
  regionName: string;
  canOpen: boolean;
  entryGate: "open" | "company_level_3" | "grid_regional";
  regionalTechLit: boolean;
  designRole: string | null;
  totalDemandMw: number;
  totalLocalSupplyMw: number;
  totalNetImportMw: number;
  totalEffectiveSupplyMw: number;
  supplyGapMw: number;
  totalBuildSlots: number;
  totalBaseSocialValue: number;
  richResources: ResourceKind[];
  recommendedBuilds: RecommendedBuildKind[];
  operatingPressureTags: OperatingPressureTag[];
  operatingPlanHints: OperatingPlanHint[];
  month: number;
  companyLevel: number;
  funds: number;
  gridLinkCost: number;
  cities: RegionCityItem[];
  gridLinks: RegionGridLinkItem[];
  linkCandidates: RegionLinkCandidate[];
}

export interface RegionQueueGridLinkOutput {
  before: ScreenRegionSnapshot;
  after: ScreenRegionSnapshot;
  result: SimResult<{ state: GameState }>;
}

export interface RegionCancelGridLinkOutput {
  before: ScreenRegionSnapshot;
  after: ScreenRegionSnapshot;
  result: SimResult<{ state: GameState }>;
}

export interface RegionAdvanceMonthDetail {
  monthFrom: number;
  monthTo: number;
  before: ScreenRegionSnapshot;
  after: ScreenRegionSnapshot;
  settleResult: SettlementReport["result"];
}

export interface RegionAdvanceMonthsOutput {
  reports: RegionAdvanceMonthDetail[];
  failed: SimResult<RegionAdvanceMonthDetail> | null;
}

export class ScreenRegion {
  constructor(
    private readonly controller: RunController,
    private readonly regionId: string
  ) {}

  getSnapshot(): ScreenRegionSnapshot {
    const regionConfig = this.controller.config.bundle.regions.find(
      (region) => region.region_id === this.regionId
    );
    const cityNameMap = new Map(
      this.controller.config.bundle.cities.map((city) => [city.city_id, city.display_name ?? city.city_id])
    );
    const cities = this.controller.config.bundle.cities
      .filter((city) => city.region_id === this.regionId)
      .map((city) => {
        const runtime = this.controller.state.cities[city.city_id];
        return {
          cityId: city.city_id,
          displayName: city.display_name ?? city.city_id,
          buildSlotCount: city.build_slot_count,
          unlockCompanyLevel: city.unlock_company_level,
          unlocked: this.controller.state.companyLevel >= city.unlock_company_level,
          operable: !!runtime,
          demandMw: runtime?.effectiveDemandMw ?? runtime?.demandMw ?? city.base_demand_mw,
          localSupplyMw: runtime?.localSupplyMw ?? 0,
          effectiveSupplyMw: runtime?.effectiveSupplyMw ?? 0,
          netImportMw: runtime?.netImportMw ?? 0,
          supplyRatio: runtime?.supplyRatio ?? 0
        };
      })
      .sort((a, b) => a.cityId.localeCompare(b.cityId));
    const regionCities = this.controller.config.bundle.cities.filter(
      (city) => city.region_id === this.regionId
    );
    const richResources: ResourceKind[] = [];
    if (regionCities.some((city) => city.wind_resource === "rich")) richResources.push("wind");
    if (regionCities.some((city) => city.solar_resource === "rich")) richResources.push("solar");
    if (regionConfig?.fossil_energy || regionCities.some((city) => city.fossil_energy)) {
      richResources.push("fossil");
    }
    const totalDemandMw = cities.reduce((sum, city) => sum + city.demandMw, 0);
    const totalEffectiveSupplyMw = cities.reduce((sum, city) => sum + city.effectiveSupplyMw, 0);

    const gridLinks = Object.values(this.controller.state.gridLinks)
      .filter((link) => cities.some((city) => city.cityId === link.fromCityId || city.cityId === link.toCityId))
      .map((link) => ({
        linkId: link.linkId,
        fromCityId: link.fromCityId,
        toCityId: link.toCityId,
        linkType: link.linkType,
        status: link.status,
        monthsRemaining: link.monthsRemaining,
        lossMw: link.lossMw,
        buildCost: link.buildCost ?? null
      }))
      .sort((a, b) => a.linkId.localeCompare(b.linkId));

    const linkCandidates = this.buildLinkCandidates(cityNameMap);

    const regionalTechLit = this.controller.state.litTechIds.includes("grid_regional");
    const canOpen = this.controller.state.companyLevel >= 3 && regionalTechLit;
    const recommendedBuilds = getRecommendedBuilds(regionConfig ?? {}, regionCities);
    const operatingPressureTags = getOperatingPressureTags({
      totalDemandMw,
      supplyGapMw: Math.max(0, totalDemandMw - totalEffectiveSupplyMw),
      totalBuildSlots: regionCities.reduce((sum, city) => sum + city.build_slot_count, 0),
      fossilEnergy: !!regionConfig?.fossil_energy || regionCities.some((city) => !!city.fossil_energy)
    });

    return {
      regionId: this.regionId,
      regionName: regionConfig?.display_name ?? this.regionId,
      canOpen,
      entryGate: canOpen
        ? "open"
        : this.controller.state.companyLevel < 3
          ? "company_level_3"
          : "grid_regional",
      regionalTechLit,
      designRole: regionConfig?.design_role ?? null,
      totalDemandMw,
      totalLocalSupplyMw: cities.reduce((sum, city) => sum + city.localSupplyMw, 0),
      totalNetImportMw: cities.reduce((sum, city) => {
        const runtime = this.controller.state.cities[city.cityId];
        return sum + (runtime?.netImportMw ?? 0);
      }, 0),
      totalEffectiveSupplyMw,
      supplyGapMw: Math.max(0, totalDemandMw - totalEffectiveSupplyMw),
      totalBuildSlots: regionCities.reduce((sum, city) => sum + city.build_slot_count, 0),
      totalBaseSocialValue: regionCities.reduce((sum, city) => sum + city.city_base_social_value, 0),
      richResources,
      recommendedBuilds,
      operatingPressureTags,
      operatingPlanHints: getOperatingPlanHints({
        recommendedBuilds,
        operatingPressureTags,
        supplyGapMw: Math.max(0, totalDemandMw - totalEffectiveSupplyMw),
        totalBuildSlots: regionCities.reduce((sum, city) => sum + city.build_slot_count, 0),
        totalDemandMw
      }),
      month: this.controller.state.currentMonth,
      companyLevel: this.controller.state.companyLevel,
      funds: this.controller.state.funds,
      gridLinkCost: getGridLinkBuildCost(this.controller.state, this.controller.config, 8),
      cities,
      gridLinks,
      linkCandidates
    };
  }

  private buildLinkCandidates(cityNameMap: Map<string, string>): RegionLinkCandidate[] {
    const candidates: RegionLinkCandidate[] = [];
    const level = this.controller.state.companyLevel;
    const unlockedCities = this.controller.config.bundle.cities.filter(
      (city) => level >= city.unlock_company_level
    );
    const linkExists = (fromCityId: string, toCityId: string): boolean => {
      const key = [fromCityId, toCityId].sort().join("::");
      return !!this.controller.state.gridLinks[key];
    };

    const region = this.controller.config.bundle.regions.find((item) => item.region_id === this.regionId);
    const regionCities = unlockedCities.filter((city) => city.region_id === this.regionId);
    const regionalTechLit = this.controller.state.litTechIds.includes("grid_regional");
    if (regionCities.length >= 2 && region) {
      const hubCity =
        regionCities.find((city) => city.city_type === "central") ?? regionCities[0];
      for (const city of regionCities) {
        if (city.city_id === hubCity.city_id) continue;
        candidates.push({
          candidateId: `${hubCity.city_id}->${city.city_id}:region`,
          fromCityId: hubCity.city_id,
          toCityId: city.city_id,
          linkType: "region",
          cost: getGridLinkBuildCost(this.controller.state, this.controller.config, 8, "region"),
          lossMw: getGridLinkLossMw(this.controller.state, this.controller.config, "region"),
          unlocked: level >= 3 && regionalTechLit,
          available: level >= 3 && regionalTechLit && !linkExists(hubCity.city_id, city.city_id),
          regionId: region.region_id,
          regionName: region.display_name ?? region.region_id,
          fromCityName: cityNameMap.get(hubCity.city_id) ?? hubCity.city_id,
          toCityName: cityNameMap.get(city.city_id) ?? city.city_id
        });
      }
    }

    return candidates.sort((a, b) => a.candidateId.localeCompare(b.candidateId));
  }

  queueGridLink(
    fromCityId: string,
    toCityId: string,
    linkType: "region" | "trunk"
  ): RegionQueueGridLinkOutput {
    const before = this.getSnapshot();
    const result = this.controller.runCommand({
      type: "queue_grid_link",
      fromCityId,
      toCityId,
      linkType
    });
    const after = this.getSnapshot();
    return { before, after, result };
  }

  cancelGridLink(linkId: string): RegionCancelGridLinkOutput {
    const before = this.getSnapshot();
    const result = this.controller.runCommand({
      type: "cancel_grid_link",
      linkId
    });
    const after = this.getSnapshot();
    return { before, after, result };
  }

  advanceOneMonth(): SimResult<RegionAdvanceMonthDetail> {
    const before = this.getSnapshot();
    const settle = this.controller.runNextMonth();
    if (!settle.ok) return settle;
    const after = this.getSnapshot();
    return {
      ok: true,
      value: {
        monthFrom: before.month,
        monthTo: after.month,
        before,
        after,
        settleResult: settle.value.report.result
      }
    };
  }

  advanceMonths(maxMonths: number): RegionAdvanceMonthsOutput {
    const reports: RegionAdvanceMonthDetail[] = [];
    let failed: SimResult<RegionAdvanceMonthDetail> | null = null;
    for (let i = 0; i < maxMonths; i += 1) {
      const month = this.advanceOneMonth();
      if (!month.ok) {
        failed = month;
        break;
      }
      reports.push(month.value);
      if (month.value.settleResult !== "continue") {
        break;
      }
    }
    return { reports, failed };
  }
}

export function createScreenRegion(controller: RunController): ScreenRegion {
  return new ScreenRegion(controller, "MAP-01");
}

export function createScreenRegionForRegion(
  controller: RunController,
  regionId: string
): ScreenRegion {
  return new ScreenRegion(controller, regionId);
}
