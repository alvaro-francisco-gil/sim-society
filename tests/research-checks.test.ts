// The acceptance scenarios of agent-research's checks.md (specification 0.1.0), sections 1 and 2.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkLedger, LEDGER_HEADER } from "../scripts/ledger-check.js";
import { runMap } from "../scripts/research-map.js";

function repo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "research-checks-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const ID = "2026-12-04-noise-floor";
const SECTIONS = ["Question", "Prediction", "What would prove it wrong", "Controls", "Setup", "Result", "Skeptic check", "Reading", "Next"];
function record(o: { status?: string; verdict?: string; sections?: string[]; skeptic?: string } = {}): string {
  const sections = o.sections ?? SECTIONS;
  return [
    `# ${ID}: the noise floor`, "",
    `- **Status:** ${o.status ?? "planned"}`, `- **Verdict:** ${o.verdict ?? "none"}`, "- **Direction:** none",
    "- **Task:** teach@1 dev", "- **Data:** generated", "- **Code:** abc123", "- **Runs:** pending", "- **Budget:** 1 h / pending", "",
    ...sections.flatMap((s) => [`## ${s}`, s === "Skeptic check" ? (o.skeptic ?? "1. Controls ran.") : "text", ""]),
  ].join("\n");
}
const row = (status = "planned", verdict = "none") => `| ${ID} | ${status} | ${verdict} | none | teach@1 dev | - | [${ID}](${ID}.md) |`;
const ledger = (...rows: string[]) => ["# Ledger", "", LEDGER_HEADER, "|---|---|---|---|---|---|---|", ...rows, ""].join("\n");

describe("the ledger check", () => {
  it("1. an empty ledger and no records pass", () => {
    expect(checkLedger(repo({ "docs/experiments/ledger.md": ledger() }))).toEqual([]);
  });
  it("2. one well-formed record and its row pass", () => {
    expect(checkLedger(repo({ "docs/experiments/ledger.md": ledger(row()), [`docs/experiments/${ID}.md`]: record() }))).toEqual([]);
  });
  it("3. a status that differs between row and record fails, naming the id and both values", () => {
    const p = checkLedger(repo({ "docs/experiments/ledger.md": ledger(row("running")), [`docs/experiments/${ID}.md`]: record({ status: "done" }) }));
    expect(p.join("\n")).toMatch(new RegExp(`${ID}.*running.*done`));
  });
  it("4. a record without a ledger row fails, naming the id", () => {
    const p = checkLedger(repo({ "docs/experiments/ledger.md": ledger(), [`docs/experiments/${ID}.md`]: record() }));
    expect(p.some((l) => l.includes(ID) && l.includes("no ledger row"))).toBe(true);
  });
  it("5. a record missing ## Controls fails, naming the id and the section", () => {
    const p = checkLedger(repo({ "docs/experiments/ledger.md": ledger(row()), [`docs/experiments/${ID}.md`]: record({ sections: SECTIONS.filter((s) => s !== "Controls") }) }));
    expect(p.some((l) => l.includes(ID) && l.includes("Controls"))).toBe(true);
  });
  it("6. sections out of order fail", () => {
    const swapped = [...SECTIONS];
    [swapped[1], swapped[5]] = [swapped[5], swapped[1]]; // Result before Prediction
    const p = checkLedger(repo({ "docs/experiments/ledger.md": ledger(row()), [`docs/experiments/${ID}.md`]: record({ sections: swapped }) }));
    expect(p.some((l) => l.includes("out of order"))).toBe(true);
  });
  it("7. a verdict outside the list fails", () => {
    const p = checkLedger(repo({ "docs/experiments/ledger.md": ledger(row("planned", "maybe")), [`docs/experiments/${ID}.md`]: record({ verdict: "maybe" }) }));
    expect(p.some((l) => l.includes("maybe"))).toBe(true);
  });
  it("8. done and supports with an empty Skeptic check fails", () => {
    const p = checkLedger(repo({ "docs/experiments/ledger.md": ledger(row("done", "supports")), [`docs/experiments/${ID}.md`]: record({ status: "done", verdict: "supports", skeptic: "" }) }));
    expect(p.some((l) => l.includes("Skeptic check"))).toBe(true);
  });
  it("9. a file without a date prefix is ignored", () => {
    expect(checkLedger(repo({ "docs/experiments/ledger.md": ledger(), "docs/experiments/README.md": "# Rules\n" }))).toEqual([]);
  });
});

const VOCAB = (rows: string[]) => ["# Research map", "", "<!-- vocabulary:start -->", "| Axis | Value | Meaning |", "|---|---|---|", ...rows, "<!-- vocabulary:end -->", "", "## Coverage", "<!-- coverage:start -->", "<!-- coverage:end -->", ""].join("\n");
const TWO_AXES = ["| task | teach | a teacher teaches a skill |", "| task | commons | a shared grove |", "| method | dialogue | taught by talk |", "| method | census | a count |"];
const ids = (n: number) => Array.from({ length: n }, (_, i) => `2026-12-0${i + 1}-run-${i + 1}`);
function mapRepo(o: { tags?: [string, string, string][]; phase?: string; assumptions?: string } = {}): string {
  const tags = o.tags ?? [];
  return repo({
    "docs/knowledge/research-map.md": VOCAB(TWO_AXES),
    "docs/knowledge/directions.md": `# Directions\n\n**Phase: ${o.phase ?? "explore"}.**\n`,
    "docs/knowledge/assumptions.md": o.assumptions ?? "# Assumptions\n",
    "docs/experiments/ledger.md": ledger(...tags.map(([id]) => `| ${id} | planned | none | none | x | - | [${id}](${id}.md) |`)),
    "docs/experiments/map-tags.md": ["# Map tags", "", "| id | task | method |", "|---|---|---|", ...tags.map(([id, t, m]) => `| ${id} | ${t} | ${m} |`), ""].join("\n"),
  });
}

describe("the map generator", () => {
  it("1. two axes, no experiments, no assumptions: 0 experiments and tables of 0", () => {
    const r = runMap(mapRepo(), "print");
    expect(r.code).toBe(0);
    expect(r.out).toContain("0 experiments tagged");
    expect(r.out).toContain("| teach | 0 |");
    expect(r.out).toContain("| commons | 0 |");
  });
  it("2. three in a row in one cell while exploring: a run of 3 and the warning", () => {
    const r = runMap(mapRepo({ tags: ids(3).map((id) => [id, "teach", "dialogue"]) }), "print");
    expect(r.out).toContain("Current run: 3 in teach/dialogue");
    expect(r.out).toContain("must leave teach/dialogue");
  });
  it("3. the same while exploiting that cell: no warning", () => {
    const r = runMap(mapRepo({ tags: ids(3).map((id) => [id, "teach", "dialogue"]), phase: "exploit teach/dialogue" }), "print");
    expect(r.out).toContain("Current run: 3");
    expect(r.out).not.toContain("must leave");
  });
  it("4. a tag value outside the vocabulary fails in every mode, naming id, axis and value", () => {
    const root = mapRepo({ tags: [[ids(1)[0], "teach", "lecture"]] });
    for (const mode of ["write", "check", "print"] as const) {
      const r = runMap(root, mode);
      expect(r.code).toBe(1);
      expect(r.out).toMatch(new RegExp(`${ids(1)[0]}.*method.*lecture`));
    }
  });
  it("5. a ledger id without a tags row fails", () => {
    const root = mapRepo();
    writeFileSync(join(root, "docs/experiments/ledger.md"), ledger(`| ${ID} | planned | none | none | x | - | [${ID}](${ID}.md) |`));
    expect(runMap(root, "check").code).toBe(1);
  });
  it("6. writing twice changes nothing the second time, and --check then passes", () => {
    const root = mapRepo({ tags: [[ids(1)[0], "teach", "dialogue"]] });
    runMap(root, "write");
    const once = readFileSync(join(root, "docs/knowledge/research-map.md"), "utf8");
    expect(runMap(root, "write").out).toContain("unchanged");
    expect(readFileSync(join(root, "docs/knowledge/research-map.md"), "utf8")).toBe(once);
    expect(runMap(root, "check").code).toBe(0);
  });
  it("7. a tag edited without regenerating: --check fails as stale", () => {
    const root = mapRepo({ tags: [[ids(1)[0], "teach", "dialogue"]] });
    runMap(root, "write");
    const tagsPath = join(root, "docs/experiments/map-tags.md");
    writeFileSync(tagsPath, readFileSync(tagsPath, "utf8").replace("| teach |", "| commons |"));
    const r = runMap(root, "check");
    expect(r.code).toBe(1);
    expect(r.out).toContain("stale");
  });
  it("8. a census-only experiment counts in the total, not in the tables", () => {
    const r = runMap(mapRepo({ tags: [[ids(1)[0], "teach", "census"]] }), "print");
    expect(r.out).toContain("1 experiments tagged, 0 model experiments");
    expect(r.out).toContain("| teach | 0 |");
  });
  it("lists untested assumptions with the experiments in their cells, and refuses unknown values", () => {
    const ok = "# Assumptions\n\n### A-world-grades: the world can grade learning\n- **Status:** untested\n- **Cells:** task=teach & method=dialogue\n";
    const r = runMap(mapRepo({ tags: [[ids(1)[0], "teach", "dialogue"]], assumptions: ok }), "print");
    expect(r.out).toContain("A-world-grades: the world can grade learning — task=teach & method=dialogue (1 experiments)");
    expect(runMap(mapRepo({ assumptions: ok.replace("dialogue", "lecture") }), "print").code).toBe(1);
  });
});
