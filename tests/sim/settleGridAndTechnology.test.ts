import { loadTestConfig } from "../helpers/testRepo.js";
import { describe, expect, it } from "vitest";
import {
  ConfigRepo,
  createInitialState,
  dispatch,
  settleNextMonth,
  defaultPorts,
  type GameState
} from "../../src/sim/index.js";

function stepMetric(
  report: { steps: Array<{ stepId: string; metrics: Record<string, number> }> },
  stepId: string,
  key: string
): number {
  return report.steps.find((step) => step.stepId === stepId)?.metrics[key] ?? 0;
}

describe("grid supply and technology effects", () => {
  function withCity(state: GameState, config: ConfigRepo, cityId: string, demandMw: number): GameState {
    const city = config.getCity(cityId);
    if (!city) {
      throw new Error(`missing ${cityId}`);
    }
    state.cities[city.city_id] = {
      cityId: city.city_id,
      demandMw,
      effectiveDemandMw: demandMw,
      localSupplyMw: 0,
      effectiveSupplyMw: 0,
      netImportMw: 0,
      supplyRatio: 0,
      cityFullyEcoSupply: true,
      ecoCapFactor: 1,
      cityBaseSocialValue: city.city_base_social_value
    };
    return state;
  }

  function withTwoCities(state: GameState, config: ConfigRepo): GameState {
    state.companyLevel = 3;
    state.litTechIds.push("grid_regional");
    withCity(state, config, "CITY-MAP01-02", 500);
    state.cities["CITY-START"].demandMw = 500;
    state.cities["CITY-START"].effectiveDemandMw = 500;
    state.facilities["fac-a"] = {
      id: "fac-a",
      cityId: "CITY-START",
      facilityId: "wind",
      tier: 1,
      outputMw: 600,
      monthlyOpex: 0,
      monthlyFuel: 0
    };
    return state;
  }

  it("M4 applies one island satisfaction rate to every connected city", () => {
    const config = loadTestConfig();
    let state = withTwoCities(createInitialState(config), config);
    const link = dispatch(
      state,
      {
        type: "queue_grid_link",
        fromCityId: "CITY-START",
        toCityId: "CITY-MAP01-02",
        linkType: "region"
      },
      config,
      defaultPorts
    );
    expect(link.ok).toBe(true);
    if (!link.ok) return;
    state = link.value.state;

    const month = settleNextMonth(state, config, defaultPorts);
    expect(month.ok).toBe(true);
    if (!month.ok) return;
    const next = month.value.state;

    expect(next.gridLinks["CITY-MAP01-02::CITY-START"]?.status).toBe("finished");
    expect(next.cities["CITY-START"].supplyRatio).toBe(0.46);
    expect(next.cities["CITY-MAP01-02"].supplyRatio).toBe(0.46);
    expect(next.cities["CITY-START"].effectiveSupplyMw).toBe(237);
    expect(next.cities["CITY-MAP01-02"].effectiveSupplyMw).toBe(237);
    expect(next.cities["CITY-MAP01-02"].netImportMw).toBe(237);
    expect(next.cities["CITY-START"].netImportMw).toBe(-363);
  });

  it("M4 subtracts the fixed regional loss from island supply", () => {
    const config = loadTestConfig();
    let state = withTwoCities(createInitialState(config), config);
    const link = dispatch(
      state,
      {
        type: "queue_grid_link",
        fromCityId: "CITY-START",
        toCityId: "CITY-MAP01-02",
        linkType: "region"
      },
      config,
      defaultPorts
    );
    expect(link.ok).toBe(true);
    if (!link.ok) return;
    state = link.value.state;

    const month = settleNextMonth(state, config, defaultPorts);
    expect(month.ok).toBe(true);
    if (!month.ok) return;
    const next = month.value.state;

    expect(next.gridLinks["CITY-MAP01-02::CITY-START"]?.lossMw).toBe(
      config.bundle.gridLoss.loss_regional_mw
    );
    const islandDemand =
      next.cities["CITY-START"].effectiveDemandMw + next.cities["CITY-MAP01-02"].effectiveDemandMw;
    const islandEffectiveSupply =
      next.cities["CITY-START"].effectiveSupplyMw + next.cities["CITY-MAP01-02"].effectiveSupplyMw;
    // 600MW 出力扣掉 125MW 固定线损后只剩 475MW，两城各分到 floor(510 * 475 / 1020) = 237MW
    expect(islandDemand).toBe(1020);
    expect(islandEffectiveSupply).toBe(474);
  });

  it("M4 keeps cities isolated while no finished link exists", () => {
    const config = loadTestConfig();
    const state = createInitialState(config);
    state.companyLevel = 2;
    state.facilities["fac-a"] = {
      id: "fac-a",
      cityId: "CITY-START",
      facilityId: "wind",
      tier: 1,
      outputMw: 600,
      monthlyOpex: 0,
      monthlyFuel: 0
    };

    const month = settleNextMonth(state, config, defaultPorts);
    expect(month.ok).toBe(true);
    if (!month.ok) return;
    const next = month.value.state;

    expect(next.cities["CITY-START"].supplyRatio).toBe(1);
    expect(next.cities["CITY-MAP01-02"].supplyRatio).toBe(0);
    expect(next.cities["CITY-MAP01-02"].netImportMw).toBe(0);
  });

  it("M4 applies rich city resource multipliers to wind and solar", () => {
    const config = loadTestConfig();
    const state = createInitialState(config);
    state.companyLevel = 2;
    state.facilities["fac-solar"] = {
      id: "fac-solar",
      cityId: "CITY-MAP01-02",
      facilityId: "solar",
      tier: 1,
      outputMw: 100,
      monthlyOpex: 0,
      monthlyFuel: 0
    };
    state.facilities["fac-wind"] = {
      id: "fac-wind",
      cityId: "CITY-MAP01-03",
      facilityId: "wind",
      tier: 1,
      outputMw: 100,
      monthlyOpex: 0,
      monthlyFuel: 0
    };

    const month = settleNextMonth(state, config, defaultPorts);
    expect(month.ok).toBe(true);
    if (!month.ok) return;

    expect(month.value.state.cities["CITY-MAP01-02"].localSupplyMw).toBe(200);
    expect(month.value.state.cities["CITY-MAP01-03"].localSupplyMw).toBe(200);
  });

  it("M3 upgrades existing wind facilities to tier 2 when wind_2 lights", () => {
    const config = loadTestConfig();
    const state = createInitialState(config);
    state.companyLevel = 2;
    state.facilities["fac-a"] = {
      id: "fac-a",
      cityId: "CITY-START",
      facilityId: "wind",
      tier: 1,
      outputMw: 90,
      monthlyOpex: 6,
      monthlyFuel: 0
    };
    state.researches["wind_2"] = {
      researchId: "rq-1-wind_2",
      techId: "wind_2",
      monthsRemaining: 1
    };

    const month = settleNextMonth(state, config, defaultPorts);
    expect(month.ok).toBe(true);
    if (!month.ok) return;
    expect(month.value.state.litTechIds).toContain("wind_2");
    expect(month.value.state.facilities["fac-a"]?.tier).toBe(2);
    expect(month.value.state.facilities["fac-a"]?.outputMw).toBe(180);
    expect(month.value.state.facilities["fac-a"]?.monthlyOpex).toBe(12);
  });

  it("M3 upgrades existing thermal facilities and fuel when thermal_2 lights", () => {
    const config = loadTestConfig();
    const state = createInitialState(config);
    state.companyLevel = 2;
    state.facilities["fac-thermal"] = {
      id: "fac-thermal",
      cityId: "CITY-START",
      facilityId: "thermal",
      tier: 1,
      outputMw: 260,
      monthlyOpex: 45,
      monthlyFuel: 3
    };
    state.researches["thermal_2"] = {
      researchId: "rq-1-thermal_2",
      techId: "thermal_2",
      monthsRemaining: 1
    };

    const month = settleNextMonth(state, config, defaultPorts);
    expect(month.ok).toBe(true);
    if (!month.ok) return;

    expect(month.value.state.facilities["fac-thermal"]?.tier).toBe(2);
    expect(month.value.state.facilities["fac-thermal"]?.outputMw).toBe(520);
    expect(stepMetric(month.value.report, "M6_opex_settlement", "opex")).toBe(90);
    expect(stepMetric(month.value.report, "M7_fuel_settlement", "fuel")).toBe(6);
  });

  it("grows city demand every month by run_config.city_demand_growth_bp", () => {
    const config = loadTestConfig();
    let state = createInitialState(config);
    expect(config.getCityDemandGrowthBp()).toBe(200);
    expect(state.cities["CITY-START"].demandMw).toBe(480);

    const first = settleNextMonth(state, config, defaultPorts);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    state = first.value.state;
    expect(state.cities["CITY-START"].demandMw).toBe(489);
    expect(state.cities["CITY-START"].effectiveDemandMw).toBe(489);

    const second = settleNextMonth(state, config, defaultPorts);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.state.cities["CITY-START"].demandMw).toBe(498);
  });

  it("applies the disaster demand shock from demand_mult_num while the debuff is active", () => {
    const config = loadTestConfig();
    const disaster = config.bundle.disasters.find((item) => item.trigger_month === 12);
    expect(disaster?.demand_mult_num).toBe(118);
    expect(disaster?.demand_mult_den).toBe(100);
    if (!disaster) return;

    let state = createInitialState(config);
    state.currentMonth = disaster.trigger_month;
    state.funds = 1000;

    const triggered = settleNextMonth(state, config, defaultPorts);
    expect(triggered.ok).toBe(true);
    if (!triggered.ok) return;
    state = triggered.value.state;
    expect(state.activeDebuffs).toHaveLength(1);
    expect(state.activeDebuffs[0]).toMatchObject({
      disasterSeq: disaster.seq,
      monthsRemaining: disaster.debuff_duration_months,
      demandMultNum: 118,
      demandMultDen: 100
    });

    const next = settleNextMonth(state, config, defaultPorts);
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    const city = next.value.state.cities["CITY-START"];
    expect(city.effectiveDemandMw).toBe(Math.floor((city.demandMw * 118) / 100));
    expect(city.effectiveDemandMw).toBeGreaterThan(city.demandMw);
  });
});
