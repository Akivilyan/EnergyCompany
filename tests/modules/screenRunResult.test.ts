import { createTestController, repoRoot } from "../helpers/testRepo.js";
import { describe, expect, it } from "vitest";
import { createScreenRunResult } from "../../src/modules/screenRunResult.js";

describe("ScreenRunResult", () => {
  it("returns null before run result phase", () => {
    const controller = createTestController(repoRoot);
    const screen = createScreenRunResult(controller);
    expect(screen.getSnapshot()).toBeNull();
  });

  it("supports victory snapshot", () => {
    const controller = createTestController(repoRoot);
    const finalDisaster = controller.config.bundle.disasters.find((d) => d.is_final);
    expect(finalDisaster).toBeTruthy();
    if (!finalDisaster) return;
    controller.state.currentMonth = controller.config.bundle.runConfig.campaign_run_target_months;
    controller.state.disastersTriggered.push(finalDisaster.seq);
    controller.state.phase = "run_result";
    controller.state.runResult = "victory";
    controller.state.funds = 120;
    controller.state.companyLevel = 3;
    controller.state.socialValueCurrent = 28;
    controller.state.cities["CITY-START"].demandMw = 500;
    controller.state.cities["CITY-START"].effectiveDemandMw = 500;
    controller.state.cities["CITY-START"].effectiveSupplyMw = 250;

    const snapshot = createScreenRunResult(controller).getSnapshot();
    expect(snapshot).not.toBeNull();
    if (!snapshot) return;
    expect(snapshot).toMatchObject({
      month: controller.config.bundle.runConfig.campaign_run_target_months,
      runResult: "victory",
      funds: 120,
      companyLevel: 3,
      socialValue: 28,
      totalDemandMw: 500,
      totalEffectiveSupplyMw: 250,
      supplyRatio: 0.5,
      finalDisasterTriggered: true,
      routeSummaryTokens: ["victory_route_complete"],
      canRunPlayableCommands: false
    });
  });

  it("supports bankrupt snapshot", () => {
    const controller = createTestController(repoRoot);
    controller.state.funds = -100;
    controller.state.bankruptConsecutiveMonths =
      controller.config.bundle.runConfig.bankrupt_consecutive_months - 1;
    controller.state.cities["CITY-START"].demandMw = 0;
    const month = controller.runNextMonth();
    expect(month.ok).toBe(true);

    const snapshot = createScreenRunResult(controller).getSnapshot();
    expect(snapshot).not.toBeNull();
    if (!snapshot) return;
    expect(snapshot.runResult).toBe("bankrupt");
    expect(snapshot.funds).toBe(-100);
    expect(snapshot.finalDisasterTriggered).toBe(false);
    expect(snapshot.routeSummaryTokens).toEqual(["bankrupt_cash_pressure"]);
    expect(snapshot.canRunPlayableCommands).toBe(false);
  });

  it("summarizes supply across every operable city", () => {
    const controller = createTestController(repoRoot);
    controller.state.phase = "run_result";
    controller.state.runResult = "bankrupt";
    const city2 = controller.config.getCity("CITY-MAP01-02");
    if (!city2) return;
    controller.state.cities["CITY-MAP01-02"] = {
      cityId: "CITY-MAP01-02",
      demandMw: 240,
      effectiveDemandMw: 240,
      localSupplyMw: 100,
      effectiveSupplyMw: 100,
      netImportMw: 0,
      supplyRatio: 0.42,
      cityFullyEcoSupply: true,
      ecoCapFactor: 1,
      cityBaseSocialValue: city2.city_base_social_value
    };
    controller.state.cities["CITY-START"].demandMw = 480;
    controller.state.cities["CITY-START"].effectiveDemandMw = 480;
    controller.state.cities["CITY-START"].effectiveSupplyMw = 480;

    const snapshot = createScreenRunResult(controller).getSnapshot();

    expect(snapshot?.totalDemandMw).toBe(720);
    expect(snapshot?.totalEffectiveSupplyMw).toBe(580);
  });
});
