import { loadTestConfig } from "../helpers/testRepo.js";
import { describe, expect, it } from "vitest";
import {
  ConfigRepo,
  CONSTRUCTION_QUEUE_MAX,
  createInitialState,
  dispatch,
  settleNextMonth,
  defaultPorts,
  type GameState
} from "../../src/sim/index.js";

describe("dispatch commands and technology setup", () => {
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

  it("runs M1-M14 in order", () => {
    const config = loadTestConfig();
    const state = createInitialState(config);
    const result = settleNextMonth(state, config, defaultPorts);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.report.steps).toHaveLength(14);
    expect(result.value.report.steps.map((s) => s.stepId)).toEqual([
      "M2_grid_progress",
      "M3_research_progress",
      "M1_construction_progress",
      "M4_supply_recalc",
      "M5_income_settlement",
      "M6_opex_settlement",
      "M7_fuel_settlement",
      "M8_loan_settlement",
      "M9_social_value_settlement",
      "M10_company_level_check",
      "M11_events_apply",
      "M12_milestones_emit",
      "M13_bankrupt_check",
      "M14_victory_check"
    ]);
  });

  it("dispatch charges the full construction cost once and queues the project", () => {
    const config = loadTestConfig();
    const state = createInitialState(config);
    const initialFunds = state.funds;

    const result = dispatch(
      state,
      { type: "queue_construction", cityId: "CITY-START", facilityId: "wind", tier: 1 },
      config,
      defaultPorts
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.state.funds).toBe(initialFunds - 150);
    expect(result.value.state.constructionQueue).toHaveLength(1);
    expect(result.value.state.constructionQueue[0]).toMatchObject({
      cityId: "CITY-START",
      facilityId: "wind",
      tier: 1,
      monthsRemaining: 2,
      slotId: "slot-1"
    });
  });

  it("dispatch fails atomically on insufficient funds", () => {
    const config = loadTestConfig();
    const state = createInitialState(config);
    state.funds = 0;
    const before = structuredClone(state);

    const result = dispatch(
      state,
      { type: "queue_construction", cityId: "CITY-START", facilityId: "wind", tier: 1 },
      config,
      defaultPorts
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("insufficient_funds");
    expect(state.funds).toBe(before.funds);
    expect(state).toEqual(before);
  });

  it("dispatch caps the global construction queue at three projects", () => {
    const config = loadTestConfig();
    let state = createInitialState(config);
    state.funds = 2000;

    for (let index = 0; index < CONSTRUCTION_QUEUE_MAX; index += 1) {
      const queued = dispatch(
        state,
        { type: "queue_construction", cityId: "CITY-START", facilityId: "wind", tier: 1 },
        config,
        defaultPorts
      );
      expect(queued.ok).toBe(true);
      if (!queued.ok) return;
      state = queued.value.state;
    }

    const blocked = dispatch(
      state,
      { type: "queue_construction", cityId: "CITY-START", facilityId: "wind", tier: 1 },
      config,
      defaultPorts
    );
    expect(blocked.ok).toBe(false);
    if (blocked.ok) return;
    expect(blocked.error).toBe("conflict_in_progress");
    expect(blocked.context?.queue_max).toBe(CONSTRUCTION_QUEUE_MAX);
  });

  it("dispatch supports start_research and enforces single queue", () => {
    const config = loadTestConfig();
    let state = createInitialState(config);
    state.companyLevel = 2;
    const initialFunds = state.funds;
    const start = dispatch(
      state,
      { type: "start_research", techId: "wind_2" },
      config,
      defaultPorts
    );
    expect(start.ok).toBe(true);
    if (!start.ok) return;
    state = start.value.state;
    expect(state.funds).toBe(initialFunds - 32);
    expect(Object.keys(state.researches)).toContain("wind_2");
    expect(state.researches["wind_2"]?.monthsRemaining).toBe(1);

    const second = dispatch(
      state,
      { type: "start_research", techId: "solar_2" },
      config,
      defaultPorts
    );
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.error).toBe("conflict_in_progress");
  });

  it("dispatch rejects research above the current company level", () => {
    const config = loadTestConfig();
    const state = createInitialState(config);
    state.companyLevel = 2;

    const result = dispatch(
      state,
      { type: "start_research", techId: "grid_regional" },
      config,
      defaultPorts
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("not_unlocked");
    expect(result.context?.required_company_level).toBe(3);
  });

  it("keeps research table cost and months for non-tech doctrine", () => {
    const config = loadTestConfig();
    let state = createInitialState(config, { doctrineId: "renewable" });
    state.companyLevel = 2;
    const initialFunds = state.funds;

    const start = dispatch(
      state,
      { type: "start_research", techId: "wind_2" },
      config,
      defaultPorts
    );

    expect(start.ok).toBe(true);
    if (!start.ok) return;
    state = start.value.state;
    expect(state.funds).toBe(initialFunds - 40);
    expect(state.researches["wind_2"]?.monthsRemaining).toBe(2);
  });

  it("dispatch supports cancel_research with full refund", () => {
    const config = loadTestConfig();
    let state = createInitialState(config);
    state.companyLevel = 2;
    const initialFunds = state.funds;
    const start = dispatch(
      state,
      { type: "start_research", techId: "wind_2" },
      config,
      defaultPorts
    );
    expect(start.ok).toBe(true);
    if (!start.ok) return;
    state = start.value.state;
    const research = state.researches["wind_2"];
    expect(research).toBeTruthy();

    const cancel = dispatch(
      state,
      { type: "cancel_research", researchId: research.researchId },
      config,
      defaultPorts
    );
    expect(cancel.ok).toBe(true);
    if (!cancel.ok) return;
    expect(cancel.value.state.funds).toBe(initialFunds);
    expect(Object.keys(cancel.value.state.researches)).toHaveLength(0);
  });

  it("dispatch cancel_research returns not_found for unknown id", () => {
    const config = loadTestConfig();
    const state = createInitialState(config);
    state.companyLevel = 2;
    const result = dispatch(
      state,
      { type: "cancel_research", researchId: "rq-missing" },
      config,
      defaultPorts
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("not_found");
  });

  it("dispatch claim_ad_reward speedup lights active research", () => {
    const config = loadTestConfig();
    let state = createInitialState(config);
    state.companyLevel = 2;
    const start = dispatch(
      state,
      { type: "start_research", techId: "wind_2" },
      config,
      defaultPorts
    );
    expect(start.ok).toBe(true);
    if (!start.ok) return;
    state = start.value.state;
    const beforeAds = state.adsRemaining;

    const speedup = dispatch(
      state,
      { type: "claim_ad_reward", adType: "speedup" },
      config,
      defaultPorts
    );
    expect(speedup.ok).toBe(true);
    if (!speedup.ok) return;
    expect(speedup.value.state.litTechIds).toContain("wind_2");
    expect(Object.keys(speedup.value.state.researches)).toHaveLength(0);
    expect(speedup.value.state.adsRemaining).toBe(beforeAds - 1);
  });

  it("dispatch claim_ad_reward speedup fails without active research", () => {
    const config = loadTestConfig();
    const state = createInitialState(config);
    const speedup = dispatch(
      state,
      { type: "claim_ad_reward", adType: "speedup" },
      config,
      defaultPorts
    );
    expect(speedup.ok).toBe(false);
    if (speedup.ok) return;
    expect(speedup.error).toBe("conflict_in_progress");
  });

  it("M3 progresses research and lights tech on completion", () => {
    const config = loadTestConfig();
    let state = createInitialState(config);
    state.companyLevel = 2;
    const start = dispatch(
      state,
      { type: "start_research", techId: "wind_2" },
      config,
      defaultPorts
    );
    expect(start.ok).toBe(true);
    if (!start.ok) return;
    state = start.value.state;

    for (let i = 0; i < 3; i += 1) {
      const month = settleNextMonth(state, config, defaultPorts);
      expect(month.ok).toBe(true);
      if (!month.ok) return;
      state = month.value.state;
    }

    expect(state.litTechIds).toContain("wind_2");
    expect(Object.keys(state.researches)).toHaveLength(0);
  });

  it("dispatch rejects construction tier above lit max", () => {
    const config = loadTestConfig();
    const state = createInitialState(config);
    state.companyLevel = 2;

    const result = dispatch(
      state,
      { type: "queue_construction", cityId: "CITY-START", facilityId: "wind", tier: 2 },
      config,
      defaultPorts
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("not_unlocked");
    expect(result.context?.tier_max).toBe(1);
  });

  it("dispatch supports tier-2 construction after matching tech is lit", () => {
    const config = loadTestConfig();
    const state = createInitialState(config);
    state.companyLevel = 2;
    state.litTechIds.push("wind_2");
    state.funds = 1000;

    const result = dispatch(
      state,
      { type: "queue_construction", cityId: "CITY-START", facilityId: "wind", tier: 2 },
      config,
      defaultPorts
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.state.funds).toBe(700);
    expect(result.value.state.constructionQueue[0]?.tier).toBe(2);
    expect(result.value.state.constructionQueue[0]?.monthsRemaining).toBe(3);
  });

  it("dispatch requires level III plus grid_regional before a regional link", () => {
    const config = loadTestConfig();
    const stateWithoutTech = withCity(createInitialState(config), config, "CITY-MAP01-02");
    stateWithoutTech.companyLevel = 3;

    const blockedByTech = dispatch(
      stateWithoutTech,
      {
        type: "queue_grid_link",
        fromCityId: "CITY-START",
        toCityId: "CITY-MAP01-02",
        linkType: "region"
      },
      config,
      defaultPorts
    );
    expect(blockedByTech.ok).toBe(false);
    if (blockedByTech.ok) return;
    expect(blockedByTech.error).toBe("not_unlocked");
    expect(blockedByTech.context?.required_tech_id).toBe("grid_regional");

    const stateLowLevel = withCity(createInitialState(config), config, "CITY-MAP01-02");
    stateLowLevel.companyLevel = 2;
    stateLowLevel.litTechIds.push("grid_regional");
    const blockedByLevel = dispatch(
      stateLowLevel,
      {
        type: "queue_grid_link",
        fromCityId: "CITY-START",
        toCityId: "CITY-MAP01-02",
        linkType: "region"
      },
      config,
      defaultPorts
    );
    expect(blockedByLevel.ok).toBe(false);
    if (blockedByLevel.ok) return;
    expect(blockedByLevel.error).toBe("not_unlocked");
    expect(blockedByLevel.context?.required_company_level).toBe(3);
  });

  it("applies grid_regional link cost discount to grid link dispatch", () => {
    const config = loadTestConfig();
    const state = withCity(createInitialState(config), config, "CITY-MAP01-02");
    state.companyLevel = 3;
    state.litTechIds.push("grid_regional");
    const initialFunds = state.funds;

    const result = dispatch(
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
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.state.funds).toBe(initialFunds - 6);
    expect(result.value.state.gridLinks["CITY-MAP01-02::CITY-START"]?.lossMw).toBe(
      config.bundle.gridLoss.loss_regional_mw
    );
    expect(result.value.state.gridLinks["CITY-MAP01-02::CITY-START"]?.buildCost).toBe(6);
  });

  it("dispatch supports cancel_grid_link with full refund while building", () => {
    const config = loadTestConfig();
    let state = withCity(createInitialState(config), config, "CITY-MAP01-02");
    state.companyLevel = 3;
    state.litTechIds.push("grid_regional");
    const initialFunds = state.funds;

    const queued = dispatch(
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
    expect(queued.ok).toBe(true);
    if (!queued.ok) return;
    state = queued.value.state;
    expect(state.funds).toBe(initialFunds - 6);

    const cancelled = dispatch(
      state,
      { type: "cancel_grid_link", linkId: "CITY-MAP01-02::CITY-START" },
      config,
      defaultPorts
    );
    expect(cancelled.ok).toBe(true);
    if (!cancelled.ok) return;
    expect(cancelled.value.state.funds).toBe(initialFunds);
    expect(cancelled.value.state.gridLinks["CITY-MAP01-02::CITY-START"]).toBeUndefined();
  });

  it("dispatch blocks cancel_grid_link after link is finished", () => {
    const config = loadTestConfig();
    const state = withCity(createInitialState(config), config, "CITY-MAP01-02");
    state.companyLevel = 2;
    state.gridLinks["CITY-MAP01-02::CITY-START"] = {
      linkId: "CITY-MAP01-02::CITY-START",
      fromCityId: "CITY-START",
      toCityId: "CITY-MAP01-02",
      linkType: "region",
      status: "finished",
      monthsRemaining: 0,
      lossMw: config.bundle.gridLoss.loss_regional_mw,
      buildCost: 8
    };

    const cancelled = dispatch(
      state,
      { type: "cancel_grid_link", linkId: "CITY-MAP01-02::CITY-START" },
      config,
      defaultPorts
    );
    expect(cancelled.ok).toBe(false);
    if (cancelled.ok) return;
    expect(cancelled.error).toBe("conflict_in_progress");
  });
});
