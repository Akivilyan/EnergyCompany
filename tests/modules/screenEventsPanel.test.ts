import { createTestController, repoRoot } from "../helpers/testRepo.js";
import { describe, expect, it } from "vitest";
import { RunController } from "../../src/modules/runController.js";
import { ACTIVE_SLOT_LIMIT, createScreenEventsPanel } from "../../src/modules/screenEventsPanel.js";

function settleTo(controller: RunController, targetMonth: number): void {
  while (controller.state.currentMonth < targetMonth && controller.state.runResult === null) {
    const month = controller.runNextMonth();
    if (!month.ok) {
      throw new Error(`settle failed: ${month.error} ${month.message}`);
    }
  }
}

function riskReservePercent(controller: RunController): number {
  const tech = controller.config.getTechnology("eng_risk_reserve");
  if (tech?.effect_type !== "modifier") return 0;
  const value = tech.effect_value.disaster_cash_pct;
  return typeof value === "number" ? value : 0;
}

describe("ScreenEventsPanel", () => {
  it("lists the fixed disaster axis from config at month 1", () => {
    const controller = createTestController(repoRoot);
    const disasters = controller.config.bundle.disasters;
    const snapshot = createScreenEventsPanel(controller).getSnapshot();

    expect(snapshot.month).toBe(1);
    expect(snapshot.upcoming.map((e) => e.triggerMonth)).toEqual(disasters.map((d) => d.trigger_month));
    expect(snapshot.upcoming[0].monthsUntilTrigger).toBe(disasters[0].trigger_month - 1);
    expect(snapshot.upcoming[0].warnLeadMonths).toBe(disasters[0].warn_lead_months);
    expect(snapshot.upcoming[0].inWarningWindow).toBe(false);
    expect(snapshot.upcoming.at(-1)?.isFinal).toBe(true);
    expect(snapshot.active).toHaveLength(0);
    expect(snapshot.expired).toHaveLength(0);
    expect(snapshot.pendingFullscreen).toBeNull();
    expect(snapshot.activeSlotLimit).toBe(ACTIVE_SLOT_LIMIT);
  });

  it("opens the warning window by configured lead months", () => {
    const controller = createTestController(repoRoot);
    const first = controller.config.bundle.disasters[0];
    settleTo(controller, first.trigger_month - first.warn_lead_months);

    const snapshot = createScreenEventsPanel(controller).getSnapshot();

    expect(snapshot.upcoming[0].monthsUntilTrigger).toBe(first.warn_lead_months);
    expect(snapshot.upcoming[0].inWarningWindow).toBe(true);
  });

  it("surfaces the first disaster as active with a pending fullscreen after its trigger month", () => {
    const controller = createTestController(repoRoot);
    const first = controller.config.bundle.disasters[0];
    controller.state.funds = 100000;
    settleTo(controller, first.trigger_month + 1);

    const panel = createScreenEventsPanel(controller);
    const snapshot = panel.getSnapshot();
    const entry = snapshot.active.find((e) => e.seq === first.seq);

    expect(entry).toBeDefined();
    if (!entry) return;
    expect(entry.needsAcknowledgement).toBe(true);
    expect(entry.incomeMultNum).toBe(first.income_mult_num);
    expect(entry.buildDurationMultNum).toBe(first.build_duration_mult_num);
    expect(snapshot.pendingFullscreen?.seq).toBe(first.seq);

    const modal = panel.getPendingFullscreenModal();
    expect(modal?.entry.seq).toBe(first.seq);
    expect(modal?.copy).toEqual({
      titleKey: `events.modal.${first.event_id}.title`,
      summaryKey: `events.modal.${first.event_id}.summary`,
      impactKey: `events.modal.${first.event_id}.impact`,
      acknowledgeButtonKey: "events.modal.action.acknowledge"
    });
  });

  it("clears the pending fullscreen flag after acknowledging", () => {
    const controller = createTestController(repoRoot);
    const first = controller.config.bundle.disasters[0];
    controller.state.funds = 100000;
    settleTo(controller, first.trigger_month + 1);

    const panel = createScreenEventsPanel(controller);
    const ack = panel.acknowledgeNextPending();

    expect(ack.ok).toBe(true);
    expect(ack.uiErrorCode).toBeNull();
    expect(ack.after.pendingFullscreen).toBeNull();
    expect(controller.state.acknowledgedDisasterSeqs).toContain(first.seq);
    expect(panel.getPendingFullscreenModal()).toBeNull();

    const repeat = panel.acknowledgeNextPending();
    expect(repeat.ok).toBe(false);
    expect(repeat.uiErrorCode).toBe("no_pending_modal");
  });

  it("reduces the upcoming cash penalty when risk reserve is lit", () => {
    const controller = createTestController(repoRoot);
    controller.state.litTechIds.push("eng_risk_reserve");
    const percent = riskReservePercent(controller);
    expect(percent).toBeLessThan(0);

    const snapshot = createScreenEventsPanel(controller).getSnapshot();
    const base = snapshot.upcoming[0].immediateCashPenalty;

    expect(snapshot.upcoming[0].adjustedCashPenalty).toBe(Math.max(0, Math.floor((base * (100 + percent)) / 100)));
    expect(snapshot.upcoming[0].cashPenaltyReduced).toBe(true);
  });

  it("reports not_active for a disaster that has not triggered yet", () => {
    const controller = createTestController(repoRoot);
    const panel = createScreenEventsPanel(controller);
    const ack = panel.acknowledgeFullscreen(2);

    expect(ack.ok).toBe(false);
    expect(ack.uiErrorCode).toBe("event_not_active");
  });

  it("reports not_found for an unknown sequence", () => {
    const controller = createTestController(repoRoot);
    const panel = createScreenEventsPanel(controller);
    const ack = panel.acknowledgeFullscreen(999);

    expect(ack.ok).toBe(false);
    expect(ack.uiErrorCode).toBe("event_not_found");
  });

  it("moves a disaster to expired after its debuff runs out", () => {
    const controller = createTestController(repoRoot);
    const first = controller.config.bundle.disasters[0];
    controller.state.funds = 100000;
    settleTo(controller, first.trigger_month + 1);
    expect(createScreenEventsPanel(controller).getSnapshot().active.find((e) => e.seq === first.seq)).toBeDefined();

    settleTo(controller, first.trigger_month + first.debuff_duration_months + 1);
    const after = createScreenEventsPanel(controller).getSnapshot();

    expect(after.active.find((e) => e.seq === first.seq)).toBeUndefined();
    expect(after.expired.find((e) => e.seq === first.seq)).toBeDefined();
  });

  it("uses the final acknowledge button key for the final disaster", () => {
    const controller = createTestController(repoRoot);
    const final = controller.config.bundle.disasters.find((d) => d.is_final);
    expect(final).toBeDefined();
    if (!final) return;

    const copy = createScreenEventsPanel(controller).getEventModalCopyBySeq(final.seq);

    expect(copy).toEqual({
      titleKey: `events.modal.${final.event_id}.title`,
      summaryKey: `events.modal.${final.event_id}.summary`,
      impactKey: `events.modal.${final.event_id}.impact`,
      acknowledgeButtonKey: "events.modal.action.acknowledge_final"
    });
  });

  it("keeps the active list inside the slot window when disasters overlap", () => {
    const controller = createTestController(repoRoot);
    controller.state.funds = 100000;
    const disasters = controller.config.bundle.disasters;
    expect(disasters.length).toBeGreaterThanOrEqual(3);

    disasters.forEach((disaster, index) => {
      disaster.trigger_month = 3 + index;
      disaster.debuff_duration_months = 12;
    });

    settleTo(controller, 6);
    const snapshot = createScreenEventsPanel(controller).getSnapshot();

    expect(snapshot.activeCount).toBe(3);
    expect(snapshot.visibleActive.length).toBe(Math.min(3, ACTIVE_SLOT_LIMIT));
    expect(snapshot.pendingFullscreenQueue.map((e) => e.seq)).toEqual([3, 2, 1]);
    expect(snapshot.pendingFullscreen?.seq).toBe(3);
  });
});
