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
import { syncOperableCities } from "../../src/sim/core/settleNextMonth.js";

function stepMetric(
  report: { steps: Array<{ stepId: string; metrics: Record<string, number> }> },
  stepId: string,
  key: string
): number {
  return report.steps.find((step) => step.stepId === stepId)?.metrics[key] ?? 0;
}

describe("economy and company growth", () => {
  function withCity(state: GameState, config: ConfigRepo, cityId: string): GameState {
    const city = config.getCity(cityId);
    if (!city) {
      throw new Error(`missing ${cityId}`);
    }
    state.cities[city.city_id] = {
      cityId: city.city_id,
      demandMw: city.base_demand_mw,
      effectiveDemandMw: city.base_demand_mw,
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

  it("M5 pays income from effective supply at run_config.income_price_per_mw", () => {
    const config = loadTestConfig();
    const state = createInitialState(config);
    expect(state.incomePricePerMw).toBe(0.3);
    state.facilities["fac-a"] = {
      id: "fac-a",
      cityId: "CITY-START",
      facilityId: "wind",
      tier: 1,
      outputMw: 5000,
      monthlyOpex: 10,
      monthlyFuel: 0
    };
    const fundsBefore = state.funds;

    const month = settleNextMonth(state, config, defaultPorts);
    expect(month.ok).toBe(true);
    if (!month.ok) return;

    const city = month.value.state.cities["CITY-START"];
    expect(city.supplyRatio).toBe(1);
    expect(stepMetric(month.value.report, "M5_income_settlement", "income")).toBe(146);
    expect(stepMetric(month.value.report, "M6_opex_settlement", "opex")).toBe(10);
    expect(month.value.state.funds).toBe(fundsBefore + 146 - 10);
  });

  it("M8 charges the active loan monthly and keeps the remaining term", () => {
    const config = loadTestConfig();
    let state = createInitialState(config);
    const loan = dispatch(state, { type: "apply_loan", loanId: "loan_1" }, config, defaultPorts);
    expect(loan.ok).toBe(true);
    if (!loan.ok) return;
    state = loan.value.state;
    const fundsAfterLoan = state.funds;

    const month = settleNextMonth(state, config, defaultPorts);
    expect(month.ok).toBe(true);
    if (!month.ok) return;

    expect(stepMetric(month.value.report, "M8_loan_settlement", "loan_paid")).toBe(3);
    expect(month.value.state.loans["loan_1"]).toMatchObject({
      principalRemaining: 27,
      monthsRemaining: 11
    });
    expect(month.value.state.funds).toBe(fundsAfterLoan - 3);
  });

  it("M13 declares bankruptcy after two consecutive months of negative funds", () => {
    const config = loadTestConfig();
    let state = createInitialState(config);
    state.funds = 0;
    state.facilities["fac-a"] = {
      id: "fac-a",
      cityId: "CITY-START",
      facilityId: "wind",
      tier: 1,
      outputMw: 0,
      monthlyOpex: 50,
      monthlyFuel: 0
    };

    const first = settleNextMonth(state, config, defaultPorts);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    state = first.value.state;
    expect(state.bankruptConsecutiveMonths).toBe(1);
    expect(state.runResult).toBeNull();

    const second = settleNextMonth(state, config, defaultPorts);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.state.bankruptConsecutiveMonths).toBe(
      config.bundle.runConfig.bankrupt_consecutive_months
    );
    expect(second.value.state.runResult).toBe("bankrupt");
    expect(second.value.state.phase).toBe("run_result");
  });

  it("M10 does not downgrade company level when SV drops", () => {
    const config = loadTestConfig();
    const state = createInitialState(config);
    state.companyLevel = 3;
    state.facilities = {};

    const month = settleNextMonth(state, config, defaultPorts);
    expect(month.ok).toBe(true);
    if (!month.ok) return;
    expect(month.value.state.companyLevel).toBe(3);
  });

  it("M9 overwrites EXP downward while M10 keeps level and unlock floor", () => {
    const config = loadTestConfig();
    const state = createInitialState(config, { doctrineId: "tech" });
    state.companyLevel = 2;
    state.socialValueCurrent = 12;
    state.facilities = {};

    const month = settleNextMonth(state, config, defaultPorts);

    expect(month.ok).toBe(true);
    if (!month.ok) return;
    expect(month.value.state.socialValueCurrent).toBe(0);
    expect(month.value.state.companyLevel).toBe(2);
    const m9 = month.value.report.steps.find((step) => step.stepId === "M9_social_value_settlement");
    const m10 = month.value.report.steps.find((step) => step.stepId === "M10_company_level_check");
    expect(m9?.metrics).toMatchObject({
      social_value_before: 12,
      social_value: 0,
      social_value_delta: -12
    });
    expect(m10?.metrics).toMatchObject({
      company_level_before: 2,
      company_level: 2,
      levels_gained: 0
    });
  });

  it("M10 reads the level-II threshold from company_levels.json", () => {
    const config = loadTestConfig();
    const level2 = config.bundle.companyLevels.find((row) => row.level === 2);
    expect(level2?.sv_threshold).toBe(8);
    if (!level2) return;

    const state = createInitialState(config);
    state.facilities["fac-thermal"] = {
      id: "fac-thermal",
      cityId: "CITY-START",
      facilityId: "thermal",
      tier: 1,
      outputMw: 260,
      monthlyOpex: 0,
      monthlyFuel: 0
    };

    const month = settleNextMonth(state, config, defaultPorts);
    expect(month.ok).toBe(true);
    if (!month.ok) return;
    // 火电非环保，EXP 走 0.8 生态系数：floor(20 * 0.53 * 0.8) = 8，刚好触到 II 级门槛
    expect(month.value.state.socialValueCurrent).toBe(8);
    expect(month.value.state.companyLevel).toBe(2);
  });

  it("M10 blocks level II when the configured threshold is not reached", () => {
    const config = loadTestConfig();
    const level2 = config.bundle.companyLevels.find((row) => row.level === 2);
    if (!level2) return;
    level2.sv_threshold = 50;
    const state = createInitialState(config);
    state.facilities = {};

    const month = settleNextMonth(state, config, defaultPorts);
    expect(month.ok).toBe(true);
    if (!month.ok) return;
    expect(month.value.state.socialValueCurrent).toBe(0);
    expect(month.value.state.companyLevel).toBe(1);
  });

  it("M10 promotes to level III when the three-city EXP crosses the configured threshold", () => {
    const config = loadTestConfig();
    const level3 = config.bundle.companyLevels.find((row) => row.level === 3);
    expect(level3?.sv_threshold).toBe(24);
    if (!level3) return;

    const state = createInitialState(config);
    state.companyLevel = 2;
    syncOperableCities(state, config);
    for (const cityId of Object.keys(state.cities)) {
      state.facilities[`fac-${cityId}`] = {
        id: `fac-${cityId}`,
        cityId,
        facilityId: "wind",
        tier: 1,
        outputMw: 5000,
        monthlyOpex: 0,
        monthlyFuel: 0
      };
    }

    const month = settleNextMonth(state, config, defaultPorts);
    expect(month.ok).toBe(true);
    if (!month.ok) return;
    expect(month.value.state.socialValueCurrent).toBe(40);
    expect(month.value.state.companyLevel).toBe(3);
  });

  it("M10 promotes tutorial run to level II with lowered threshold", () => {
    const config = loadTestConfig();
    const state = createInitialState(config, { doctrineId: "tutorial" });
    const month = settleNextMonth(state, config, defaultPorts);
    expect(month.ok).toBe(true);
    if (!month.ok) return;
    expect(month.value.state.companyLevel).toBe(2);
  });

  it("M10 tutorial level-II threshold reads from run config", () => {
    const config = loadTestConfig();
    config.bundle.runConfig.tutorial_level2_sv_threshold = 5;
    const state = createInitialState(config, { doctrineId: "tutorial" });
    const month = settleNextMonth(state, config, defaultPorts);
    expect(month.ok).toBe(true);
    if (!month.ok) return;
    expect(month.value.state.companyLevel).toBe(1);
  });

  it("M10 can upgrade to level II after the first wind buildout", () => {
    const config = loadTestConfig();
    let state = createInitialState(config, { doctrineId: "tech" });
    state.funds = 1000;

    for (let index = 0; index < 3; index += 1) {
      const build = dispatch(
        state,
        { type: "queue_construction", cityId: "CITY-START", facilityId: "wind", tier: 1 },
        config,
        defaultPorts
      );
      expect(build.ok).toBe(true);
      if (!build.ok) return;
      state = build.value.state;
    }

    for (let index = 0; index < 4 && state.companyLevel < 2; index += 1) {
      const month = settleNextMonth(state, config, defaultPorts);
      expect(month.ok).toBe(true);
      if (!month.ok) return;
      state = month.value.state;
    }
    expect(state.companyLevel).toBe(2);
  });

  it("syncOperableCities materializes unlocked cities during settle", () => {
    const config = loadTestConfig();
    const state = createInitialState(config);
    state.companyLevel = 2;

    const month = settleNextMonth(state, config, defaultPorts);
    expect(month.ok).toBe(true);
    if (!month.ok) return;
    expect(month.value.state.cities["CITY-MAP01-02"]).toBeTruthy();
    expect(month.value.state.cities["CITY-MAP01-03"]).toBeTruthy();
  });

  it("syncOperableCities keeps the run inside the three v0 cities", () => {
    const config = loadTestConfig();
    const state = createInitialState(config);
    state.companyLevel = 3;

    const month = settleNextMonth(state, config, defaultPorts);
    expect(month.ok).toBe(true);
    if (!month.ok) return;
    expect(Object.keys(month.value.state.cities).sort()).toEqual([
      "CITY-MAP01-02",
      "CITY-MAP01-03",
      "CITY-START"
    ]);
    expect(month.value.state.cities["CITY-MAP02-01"]).toBeUndefined();
  });
});
