import type { GameState } from "../sim/index.js";
import type { RunController } from "./runController.js";

/** 结果页只解释两种终局，并给出唯一的直接原因。 */
export type RunResultSummaryToken = "victory_route_complete" | "bankrupt_cash_pressure";

export interface RunResultSnapshot {
  month: number;
  runResult: Exclude<GameState["runResult"], null>;
  funds: number;
  companyLevel: number;
  socialValue: number;
  totalDemandMw: number;
  totalEffectiveSupplyMw: number;
  supplyRatio: number;
  disastersTriggeredCount: number;
  finalDisasterTriggered: boolean;
  routeSummaryTokens: RunResultSummaryToken[];
  canRunPlayableCommands: false;
}

export class ScreenRunResult {
  constructor(private readonly controller: RunController) {}

  getSnapshot(): RunResultSnapshot | null {
    const state = this.controller.state;
    if (state.runResult === null || state.phase !== "run_result") return null;
    const finalDisaster = this.controller.config.bundle.disasters.find((item) => item.is_final);
    const finalDisasterTriggered = finalDisaster
      ? state.disastersTriggered.includes(finalDisaster.seq)
      : false;
    let totalDemandMw = 0;
    let totalEffectiveSupplyMw = 0;
    for (const city of Object.values(state.cities)) {
      totalDemandMw += city.effectiveDemandMw ?? city.demandMw;
      totalEffectiveSupplyMw += city.effectiveSupplyMw;
    }
    return {
      month: state.currentMonth,
      runResult: state.runResult,
      funds: state.funds,
      companyLevel: state.companyLevel,
      socialValue: state.socialValueCurrent,
      totalDemandMw,
      totalEffectiveSupplyMw,
      supplyRatio:
        totalDemandMw <= 0 ? 0 : Math.min(1, totalEffectiveSupplyMw / totalDemandMw),
      disastersTriggeredCount: state.disastersTriggered.length,
      finalDisasterTriggered,
      routeSummaryTokens:
        state.runResult === "victory"
          ? ["victory_route_complete"]
          : ["bankrupt_cash_pressure"],
      canRunPlayableCommands: false
    };
  }
}

export function createScreenRunResult(controller: RunController): ScreenRunResult {
  return new ScreenRunResult(controller);
}
