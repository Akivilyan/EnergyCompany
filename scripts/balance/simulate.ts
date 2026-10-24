import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfigRepoFromVerticalSlice } from "../../src/sim/config/configRepo.node.js";
import { RunController } from "../../src/modules/runController.js";
import { createInitialState } from "../../src/sim/core/createInitialState.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const config = loadConfigRepoFromVerticalSlice(root);
const controller = new RunController(config, createInitialState(config, { difficultyId: "simple" }));

const facilities = config.bundle.facilities.filter((f) => ["wind", "solar", "thermal"].includes(f.facility_id));
const cost = (id: string) => facilities.find((f) => f.facility_id === id)?.build_cost_total ?? 999;
const output = (id: string) => facilities.find((f) => f.facility_id === id)?.output_capacity_mw ?? 0;

function occupiedSlots(cityId: string): Set<string> {
  const used = new Set<string>();
  for (const f of Object.values(controller.state.facilities)) if (f.cityId === cityId && f.slotId) used.add(f.slotId);
  for (const q of controller.state.constructionQueue) if (q.cityId === cityId && q.slotId) used.add(q.slotId);
  return used;
}

function buildOnce(): boolean {
  const queueActive = controller.state.constructionQueue.length;
  if (queueActive >= 3) return false;
  const entries = Object.values(controller.state.cities)
    .map((c) => ({ c, deficit: c.demandMw - c.effectiveSupplyMw }))
    .filter((e) => e.deficit > 0)
    .sort((a, b) => b.deficit - a.deficit);
  for (const entry of entries) {
    const city = config.getCity(entry.c.cityId);
    if (!city) continue;
    const used = occupiedSlots(entry.c.cityId);
    const free = Array.from({ length: city.build_slot_count }, (_, i) => `slot-${i + 1}`).find((s) => !used.has(s));
    if (!free) continue;
    const pick = pickFacility(entry.c.cityId, entry.deficit);
    if (!pick) continue;
    const result = controller.runCommand({
      type: "queue_construction",
      cityId: entry.c.cityId,
      facilityId: pick,
      tier: 1,
      slotId: free
    });
    if (result.ok) return true;
  }
  return false;
}

function pickFacility(cityId: string, deficit: number): string | null {
  const funds = controller.state.funds;
  const thermal = cost("thermal");
  if (deficit > output("thermal") * 0.8 && funds >= thermal) return "thermal";
  if (funds >= cost("wind")) return "wind";
  if (funds >= cost("solar")) return "solar";
  if (funds >= thermal) return "thermal";
  return null;
}

function researchOnce(): boolean {
  if (Object.keys(controller.state.researches).length > 0) return false;
  const lit = new Set(controller.state.litTechIds);
  const candidates = config.bundle.technologies
    .filter((t) => (t.company_level_min ?? 1) <= controller.state.companyLevel)
    .filter((t) => !lit.has(t.tech_id) && !t.starts_lit)
    .filter((t) => (t.requires_lit ?? []).every((id) => lit.has(id)))
    .filter((t) => controller.state.funds >= (t.research_cost ?? 0) + 200)
    .sort((a, b) => (a.research_cost ?? 0) - (b.research_cost ?? 0));
  const pick = candidates[0];
  if (!pick) return false;
  return controller.runCommand({ type: "start_research", techId: pick.tech_id }).ok;
}

const rows: string[] = [];
for (let month = 1; month <= 36; month += 1) {
  let built = 0;
  while (buildOnce()) built += 1;
  while (researchOnce()) break;
  const before = controller.state.funds;
  const result = controller.runNextMonth();
  if (!result.ok) {
    rows.push(`M${month}: settle error ${result.error}`);
    break;
  }
  const state = controller.state;
  const cities = Object.values(state.cities).map((c) => `${c.cityId}:${c.effectiveSupplyMw}/${c.demandMw}`).join(" ");
  rows.push(
    `M${String(month).padStart(2)} funds=${String(state.funds).padStart(5)} (±${String(state.funds - before).padStart(4)}) ` +
      `lvl=${state.companyLevel} builds=${built} ${cities} result=${state.runResult ?? "-"}`
  );
  if (state.runResult) break;
}
console.log(rows.join("\n"));
