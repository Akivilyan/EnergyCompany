import { loadTestConfig, repoRoot } from "../helpers/testRepo.js";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfigRepoFromJsonDir } from "../../src/app/loadConfigRecords.js";
import { buildConfigBundle, configRepoFromBundle } from "../../src/sim/config/configBundle.js";
import { loadConfigRepoFromConfigDir } from "../../src/sim/config/configRepo.node.js";

const sliceDir = path.join(repoRoot, "docs", "design", "data", "vertical-slice-v0");

describe("buildConfigBundle", () => {
  it("fromBundle matches loadFromConfigDir for vertical slice", () => {
    const fromDir = loadConfigRepoFromConfigDir(sliceDir);
    const fromBundle = configRepoFromBundle(buildConfigBundle(fromDir.bundle));
    expect(fromBundle.bundle.regions.length).toBe(fromDir.bundle.regions.length);
    expect(fromBundle.bundle.cities.length).toBe(fromDir.bundle.cities.length);
    expect(fromBundle.bundle.runConfig.campaign_run_target_months).toBe(
      fromDir.bundle.runConfig.campaign_run_target_months
    );
  });

  it("loadConfigRepoFromJsonDir matches vertical slice records", () => {
    const fromRecords = loadConfigRepoFromJsonDir(sliceDir);
    const fromSlice = loadTestConfig();
    expect(fromRecords.bundle.facilities.length).toBe(fromSlice.bundle.facilities.length);
    expect(fromRecords.bundle.technologies.length).toBe(fromSlice.bundle.technologies.length);
    expect(fromRecords.bundle.gridLoss).toEqual(fromSlice.bundle.gridLoss);
  });

  it("keeps grid loss config aligned with grid design ratios", () => {
    const config = loadTestConfig();
    expect(config.bundle.gridLoss.core_reference_demand_mw).toBe(1200);
    expect(config.bundle.gridLoss.ordinary_city_reference_demand_mw).toBe(500);
    expect(config.bundle.gridLoss.loss_regional_mw).toBe(125);
  });

  it("only exposes the five v0 technologies", () => {
    const config = loadTestConfig();
    expect(
      config.bundle.technologies.map((tech) => [
        tech.tech_id,
        tech.company_level_min,
        tech.research_cost
      ])
    ).toEqual([
      ["wind_2", 2, 40],
      ["solar_2", 2, 40],
      ["thermal_2", 2, 45],
      ["grid_regional", 3, 55],
      ["eng_risk_reserve", 4, 68]
    ]);
  });

  it("keeps the three v0 cities with their unlock levels", () => {
    const config = loadTestConfig();
    expect(
      config.bundle.cities.map((city) => [city.city_id, city.unlock_company_level])
    ).toEqual([
      ["CITY-START", 1],
      ["CITY-MAP01-02", 2],
      ["CITY-MAP01-03", 2]
    ]);
    expect(new Set(config.bundle.cities.map((city) => city.region_id))).toEqual(
      new Set(["MAP-01"])
    );
  });

  it("loads tech doctrine L1 research meta from vertical slice config", () => {
    const config = loadTestConfig();

    expect(config.bundle.doctrineMetaTechL1).toEqual(
      expect.objectContaining({
        doctrine_id: "tech",
        meta_level: 1,
        research_cost_pct: 80,
        research_months_reduction: 1
      })
    );
  });
});
