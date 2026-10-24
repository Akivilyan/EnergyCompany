import { createTestController, loadTestConfig, repoRoot } from "../helpers/testRepo.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  StubRewardedAdProvider,
  type RewardedAdOutcome,
  type RewardedAdProvider,
  type RewardedAdRequest
} from "../../src/infra/monetization/rewardedAdProvider.js";
import { RunController } from "../../src/modules/runController.js";
import { createScreenCityDetail } from "../../src/modules/screenCityDetail.js";
import { createScreenTechTree } from "../../src/modules/screenTechTree.js";

class AsyncOnlyRewardedAdProvider implements RewardedAdProvider {
  showRewardedAd(_request: RewardedAdRequest): RewardedAdOutcome {
    return {
      status: "failed",
      provider: "stub",
      providerCode: "sync_not_supported",
      message: "sync path should not be used"
    };
  }

  showRewardedAdAsync(_request: RewardedAdRequest): Promise<RewardedAdOutcome> {
    return Promise.resolve({ status: "completed", provider: "stub", providerCode: "async_only" });
  }
}

describe("ScreenTechTree", () => {
  it("blocks research entry below level II", () => {
    const controller = createTestController(repoRoot);
    const screen = createScreenTechTree(controller);

    const start = screen.startResearch("wind_2");
    expect(start.result.ok).toBe(false);
    if (!start.result.ok) {
      expect(start.result.error).toBe("not_unlocked");
    }
    expect(start.uiErrorCode).toBe("tech_locked");
    expect(start.uiCopy).toEqual({
      messageKey: "tech_tree.error.tech_locked",
      actionKey: "tech_tree.action.go_company_upgrade"
    });
    expect(start.before.canOpen).toBe(false);
  });

  it("supports start and cancel research with fund refund", () => {
    const controller = createTestController(repoRoot);
    controller.state.companyLevel = 2;
    const screen = createScreenTechTree(controller);
    const start = screen.startResearch("wind_2");
    expect(start.result.ok).toBe(true);
    const active = screen.getSnapshot().activeResearch;
    expect(active).not.toBeNull();
    if (!active) return;

    const cancel = screen.cancelResearch(active.researchId);
    expect(cancel.result.ok).toBe(true);
    if (!cancel.result.ok) return;
    expect(cancel.uiErrorCode).toBeNull();
    expect(cancel.uiCopy).toBeNull();
    expect(cancel.after.activeResearch).toBeNull();
    expect(cancel.after.funds).toBe(cancel.before.funds + 32);
  });

  it("research can complete to lit through monthly settle", () => {
    const controller = createTestController(repoRoot);
    controller.state.companyLevel = 2;
    const screen = createScreenTechTree(controller);
    const start = screen.startResearch("wind_2");
    expect(start.result.ok).toBe(true);

    const advance = controller.advanceMonths(3);
    expect(advance.failed).toBeNull();
    const after = screen.getSnapshot();
    expect(after.activeResearch).toBeNull();
    expect(after.litTechIds).toContain("wind_2");
  });

  it("previews and applies thermal II to the existing city facility in one visible route", () => {
    const controller = createTestController(repoRoot);
    controller.state.funds = 1000;
    const city = createScreenCityDetail(controller, "CITY-START");
    const queued = city.queueConstruction("thermal", 1, "slot-2");
    expect(queued.ok).toBe(true);
    if (!queued.ok) return;
    expect(queued.value.result.ok).toBe(true);
    expect(city.advanceMonths(3).failed).toBeNull();
    expect(city.getSnapshot()?.companyLevel).toBe(2);

    const tech = createScreenTechTree(controller);
    const thermal2 = tech.getSnapshot().technologies.find((item) => item.techId === "thermal_2");
    expect(thermal2?.status).toBe("unlocked");
    expect(thermal2?.researchCost).toBe(36);
    expect(thermal2?.researchMonths).toBe(1);
    expect(thermal2?.facilityEffectPreview).toEqual({
      facilityId: "thermal",
      currentTier: 1,
      unlockedTier: 2,
      affectedFacilityCount: 1,
      currentOutputMw: 260,
      projectedOutputMw: 520
    });

    const start = tech.startResearch("thermal_2");
    expect(start.result.ok).toBe(true);
    expect(start.after.funds).toBe(start.before.funds - 36);
    expect(start.after.activeResearch?.monthsRemaining).toBe(1);

    const month = city.advanceOneMonth();
    expect(month.ok).toBe(true);
    if (!month.ok) return;
    expect(month.value.research.completed).toEqual([{ techId: "thermal_2", displayName: "火电·II" }]);
    expect(month.value.research.activeAfter).toBeNull();
    expect(month.value.research.facilityTierChanges).toEqual([
      expect.objectContaining({
        facilityId: "thermal",
        tierBefore: 1,
        tierAfter: 2,
        outputMwBefore: 260,
        outputMwAfter: 520
      })
    ]);
    expect(month.value.after.supplyRatio).toBe(1);
    expect(month.value.after.facilities[0]).toMatchObject({
      facilityId: "thermal",
      tier: 2,
      outputMw: 520
    });
  });

  it("maps speedup ad errors and success for UI", () => {
    const controller = createTestController(repoRoot);
    controller.state.companyLevel = 2;
    const screen = createScreenTechTree(controller);

    const noActive = screen.speedupResearchByAd();
    expect(noActive.result.ok).toBe(false);
    expect(noActive.uiErrorCode).toBe("no_active_research");
    expect(noActive.uiCopy).toEqual({
      messageKey: "tech_tree.error.no_active_research",
      actionKey: "tech_tree.action.start_research_first"
    });

    const start = screen.startResearch("wind_2");
    expect(start.result.ok).toBe(true);
    const speedup = screen.speedupResearchByAd();
    expect(speedup.result.ok).toBe(true);
    expect(speedup.uiErrorCode).toBeNull();
    expect(speedup.uiCopy).toBeNull();
    expect(speedup.after.activeResearch).toBeNull();
    expect(speedup.after.litTechIds).toContain("wind_2");
  });

  it("maps cancelled ad playback without consuming ads or lighting tech", () => {
    const controller = createTestController(repoRoot);
    controller.state.companyLevel = 2;
    const screen = createScreenTechTree(
      controller,
      new StubRewardedAdProvider({ kind: "always_cancel" })
    );
    const start = screen.startResearch("wind_2");
    expect(start.result.ok).toBe(true);

    const speedup = screen.speedupResearchByAd();
    expect(speedup.result.ok).toBe(false);
    expect(speedup.uiErrorCode).toBe("ad_not_completed");
    expect(speedup.after.activeResearch).not.toBeNull();
    expect(speedup.after.litTechIds).not.toContain("wind_2");
    expect(controller.state.adsRemaining).toBe(10);
  });

  it("speeds up active research through async ad provider", async () => {
    const controller = createTestController(repoRoot);
    controller.state.companyLevel = 2;
    const screen = createScreenTechTree(controller, new AsyncOnlyRewardedAdProvider());
    const start = screen.startResearch("wind_2");
    expect(start.result.ok).toBe(true);

    const speedup = await screen.speedupResearchByAdAsync();
    expect(speedup.result.ok).toBe(true);
    expect(speedup.uiErrorCode).toBeNull();
    expect(speedup.after.activeResearch).toBeNull();
    expect(speedup.after.litTechIds).toContain("wind_2");
    expect(controller.state.adsRemaining).toBe(9);
  });

  it("exposes technology list snapshot with current unlock states", () => {
    const controller = createTestController(repoRoot);
    controller.state.companyLevel = 2;
    const screen = createScreenTechTree(controller);

    const snapshot = screen.getSnapshot();
    const wind2 = snapshot.technologies.find((item) => item.techId === "wind_2");
    const gridRegional = snapshot.technologies.find((item) => item.techId === "grid_regional");

    expect(wind2?.status).toBe("unlocked");
    expect(wind2?.displayName).toBe("风电·II");
    expect(gridRegional?.status).toBe("locked");
    expect(wind2?.effectSummary).toBe("wind tier <= 2");
    expect(wind2?.researchCost).toBe(32);
    expect(wind2?.researchMonths).toBe(1);
    expect(snapshot.researchableTechIds).toEqual(["solar_2", "thermal_2", "wind_2"]);
  });

  it("exposes the v0 engineering and grid effects for the demo branch", () => {
    const controller = createTestController(repoRoot);
    controller.state.companyLevel = 4;
    const screen = createScreenTechTree(controller);

    const snapshot = screen.getSnapshot();
    const riskReserve = snapshot.technologies.find((item) => item.techId === "eng_risk_reserve");
    const gridRegional = snapshot.technologies.find((item) => item.techId === "grid_regional");

    expect(riskReserve?.status).toBe("unlocked");
    expect(riskReserve?.effectSummary).toBe("disaster cash -15%");
    expect(gridRegional?.effectSummary).toBe("regional grid cost -25%");
  });

});
