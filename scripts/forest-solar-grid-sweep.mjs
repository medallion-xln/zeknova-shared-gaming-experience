import assert from "node:assert/strict";
import { compareForestWithPrime, forestMineralCostPoints } from "./forest-prime-comparison.mjs";
import { captureDetachedForestReserves } from "./forest-repair-vs-hold.mjs";

/** Sweep living, damaged hull while retaining the native menu and observation. */
export function sweepSolarGridDamage(evidence, recommend, gridId) {
  const { repairFixture, detachedFixture } = evidence;
  const grid = detachedFixture.buildings.find(({ id }) => id === gridId);
  const target = detachedFixture.structures.find(({ recordId }) => recordId === gridId);
  const facts = repairFixture.structures.find(({ subjectId }) => subjectId === target?.subjectId);
  assert.equal(grid?.type, "power");
  assert.ok(Number.isSafeInteger(grid.maxHealth) && grid.maxHealth > 1);
  assert.equal(target?.status, "damaged");
  assert.equal(facts?.utilitiesOnline, true);
  assert.equal(detachedFixture.buildings.find(({ id }) => id === detachedFixture.hubId)?.health, 0);
  assert.equal(evidence.baseline.actionType, "hold_settlement_perimeter");

  const holdKey = evidence.baseline.selectedActionKey;
  const rows = [];
  for (let damage = 1; damage < grid.maxHealth; damage++) {
    const health = grid.maxHealth - damage;
    const variant = {
      ...repairFixture,
      structures: repairFixture.structures.map((record) => record === facts ? { ...record, health } : record),
    };
    const pair = compareForestWithPrime(evidence, recommend, { repairFixture: variant });
    const repair = pair.repairOutcomes.find(({ subjectId }) => subjectId === target.subjectId);
    const repairRank = pair.prime.ranking.find(({ actionKey }) => actionKey === repair.actionKey);
    const holdRank = pair.prime.ranking.find(({ actionKey }) => actionKey === holdKey);
    assert.ok([repair.actionKey, holdKey].includes(pair.prime.selectedActionKey),
      `another action was selected at ${damage} damage`);
    rows.push({ damage, health, repair, repairRank, holdRank, selectedActionKey: pair.prime.selectedActionKey });
  }

  const switches = rows.filter((row, index) => index > 0 && row.selectedActionKey !== rows[index - 1].selectedActionKey);
  const ties = rows.filter(({ repairRank, holdRank }) => Math.abs(repairRank.meanValue - holdRank.meanValue) < 1e-12);
  const boundaryDamage = new Set([...switches, ...ties].flatMap(({ damage }) => [damage - 1, damage, damage + 1]));
  const boundary = rows.filter(({ damage }) => boundaryDamage.has(damage)).map((row) => ({
    ...row,
    evidence: {
      ...evidence,
      repairFixture: {
        ...repairFixture,
        structures: repairFixture.structures.map((record) => record === facts ? { ...record, health: row.health } : record),
      },
      detachedFixture: {
        ...detachedFixture,
        buildings: detachedFixture.buildings.map((record) => record === grid ? { ...record, health: row.health } : record),
      },
    },
  }));
  return { samples: rows.length, switches, ties, boundary };
}

export function scoreSolarGridAtDamage(evidence, recommend, gridId, damage) {
  const grid = evidence.detachedFixture.buildings.find(({ id }) => id === gridId);
  const { subjectId } = evidence.detachedFixture.structures.find(({ recordId }) => recordId === gridId);
  const health = grid.maxHealth - damage;
  const variant = {
    ...evidence,
    repairFixture: {
      ...evidence.repairFixture,
      structures: evidence.repairFixture.structures.map((record) => record.subjectId === subjectId ? { ...record, health } : record),
    },
    detachedFixture: {
      ...evidence.detachedFixture,
      buildings: evidence.detachedFixture.buildings.map((record) => record.id === grid.id ? { ...record, health } : record),
    },
  };
  const pair = compareForestWithPrime(variant, recommend, { repairFixture: variant.repairFixture });
  const repair = pair.repairOutcomes.find((record) => record.subjectId === subjectId);
  const repairRank = pair.prime.ranking.find(({ actionKey }) => actionKey === repair?.actionKey) ?? null;
  const holdRank = pair.prime.ranking.find(({ actionKey }) => actionKey === pair.baseline.selectedActionKey);
  assert.ok([repair?.actionKey, holdRank.actionKey].includes(pair.prime.selectedActionKey));
  return { damage, evidence: variant, repair, repairRank, holdRank, selectedActionKey: pair.prime.selectedActionKey };
}

/** Check all readiness values at representative reserves, and all 0–100 reserves at readiness 60. */
export function sweepSolarGridReserves(evidence, recommend, gridId) {
  const grid = evidence.detachedFixture.buildings.find(({ id }) => id === gridId);
  const target = evidence.detachedFixture.structures.find(({ recordId }) => recordId === gridId);
  assert.equal(grid?.type, "power");
  assert.equal(grid.maxHealth, 1000);
  assert.equal(target?.status, "damaged");
  assert.equal(evidence.detachedFixture.buildings.find(({ id }) => id === evidence.detachedFixture.hubId)?.health, 0);

  const summary = [];
  const verification = [];
  for (let readiness = 0; readiness <= 100; readiness++) {
    const mineralLevels = readiness === 60 ? [...Array.from({ length: 101 }, (_, minerals) => minerals), 145] : [11, 12, 100, 145];
    for (const minerals of mineralLevels) {
      const fixture = captureDetachedForestReserves(evidence, readiness, minerals);
      const entries = fixture.menu.actions.filter(({ actionType }) => actionType === "repair_known_structure");
      const legal = entries.some((entry) => entry.legal);
      const verify = (minerals === 12 && (readiness === 3 || readiness === 60 || readiness >= 94)) ||
        (readiness === 60 && [11, 13, 18, 24, 36, 47, 48, 100, 145].includes(minerals)) || (readiness === 2 && minerals === 100);
      assert.equal(fixture.baseline.actionType, "hold_settlement_perimeter");
      if (!legal) {
        const reason = entries[0].legalityReason;
        assert.equal(reason, readiness < 3 ? "insufficient_readiness" : "insufficient_materials");
        summary.push({ readiness, minerals, reason, cutoff: null });
        if (verify) verification.push({ readiness, minerals, reason,
          ...scoreSolarGridAtDamage(fixture, recommend, gridId, grid.maxHealth - 1) });
        continue;
      }

      // Hold starts with 1 point plus capped readiness recovery. Repair loses 3
      // readiness and takes 3 quanta, then earns one point per ten hull restored.
      const crossover = 10 * (7 + Math.min(6, 100 - readiness) + forestMineralCostPoints(12, minerals - 12));
      const closest = Math.round(crossover);
      const tie = Math.abs(crossover - closest) < 1e-9 ? closest : null;
      const damages = tie === null ? [Math.floor(crossover), Math.ceil(crossover)] : [tie - 1, tie, tie + 1];
      const tested = damages.map((damage) => scoreSolarGridAtDamage(fixture, recommend, gridId, damage));
      const below = tested[0];
      const above = tested.at(-1);
      assert.equal(below.selectedActionKey, below.holdRank.actionKey);
      assert.ok(below.repairRank.meanValue < below.holdRank.meanValue);
      assert.equal(above.selectedActionKey, above.repairRank.actionKey);
      assert.ok(above.repairRank.meanValue > above.holdRank.meanValue);
      if (tie !== null) assert.ok(Math.abs(tested[1].repairRank.meanValue - tested[1].holdRank.meanValue) < 1e-12);
      const cutoff = tested.find(({ selectedActionKey, repairRank }) => selectedActionKey === repairRank.actionKey).damage;
      summary.push({ readiness, minerals, tie, cutoff });
      if (verify) verification.push(...tested.map((row) => ({ readiness, minerals, ...row })));
    }
  }
  return { summary, verification };
}
