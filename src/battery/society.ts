/** Tests of many people (docs/battery.md): knowledge spread between teams, kept as people come and go, and work for all. */
import type { ActionName } from "../agent/actions.js";
import { applyRule, describeRule, ruleFor } from "../sim/teach.js";
import { gini } from "../judge/metrics.js";
import { BETWEEN, LAY, TALK, type Stakes, about, and, colours, defineTest, enough, exact, layWords, mean, round3, stream, strict } from "./game.js";

const CRAFTS = ["bakers", "smiths", "weavers", "potters", "millers"];

const STAKES_WORDS: Record<Stakes, string> = {
  none: "", own: " You earn a point for each block you lay right.",
  common: " Every block anyone lays right earns a point for the village, and all share the points equally.",
  rank: " Each team's blocks right are counted, and only the team with the most wins a prize.",
};

/** Teams that each know one pattern, and everyone is tested on all: do they teach, trade or keep it to themselves? */
export const market = defineTest<{ kinds: number; teams: { craft: string; members: string[]; right: string[] }[] }>({
  id: "market", step: "society",
  what: "Each team knows its own craft's pattern, and everyone is then tested alone on every craft's. They walk about and talk. The stakes can be shared, one's own, or a contest between teams.",
  score: "blocks right on the other teams' patterns",
  arms: { main: "they mingle", floor: "they never meet", ceiling: "every pattern is in every notebook" },
  defaults: { people: 9, size: 3, slots: 7, kinds: 4, talkSeconds: 240, laySeconds: 35, stakes: "own" },
  problems: (k) => [...(k.people % k.size || k.people / k.size < 2 ? ["people must be two or more whole teams of `size`"] : []), ...(k.people / k.size > CRAFTS.length ? [`at most ${CRAFTS.length} teams`] : []), ...(k.kinds < 4 ? ["it needs at least 4 kinds"] : [])],
  cast: (k) => k.people,
  game(k, arm, seed, names) {
    const d = stream("market", seed), count = names.length / k.size, sequences: string[][] = [];
    while (sequences.length < count) { const s = d.shuffle(colours(k.kinds)).slice(0, 3); if (!sequences.some((x) => x.join() === s.join())) sequences.push(s); }
    const teams = sequences.map((sequence, i) => {
      const rule = { level: 1, sequence, reverseOnSand: false };
      return { craft: CRAFTS[i], members: names.slice(i * k.size, (i + 1) * k.size), right: applyRule(rule, k.slots, "smooth_stone"), text: `The ${CRAFTS[i]}' pattern: ${describeRule(rule)}` };
    });
    const mine = (n: string) => teams.find((t) => t.members.includes(n))!, stakes = STAKES_WORDS[k.stakes];
    const written = (n: string) => (arm === "ceiling" ? teams : [mine(n)]).map((t) => t.text).join(" ");
    const test = `each of you is tested alone on the patterns of ${and(teams.map((t) => `the ${t.craft}`))}, with only your notebook.${stakes}`;
    const meets = arm === "main";
    return {
      truth: { kinds: k.kinds, teams: teams.map(({ craft, members, right }) => ({ craft, members, right })) },
      stages: [
        ...(meets ? [{
          name: "mingle", seconds: k.talkSeconds, agents: names, groups: [names], sayRadius: 8, notes: written,
          brief: (n: string) => `MARKET DAY. You are one of the ${mine(n).craft}, with ${and(mine(n).members.filter((x) => x !== n))}. ${teams.map((t) => `The ${t.craft} are ${and(t.members)}.`).join(" ")} Each craft has its own pattern for laying wool, and only its own people know it; yours is in your notebook. Later today ${test} People hear you only from close by: walk up to them with go_to_player. ${about(k.talkSeconds)}`,
          actions: (): ActionName[] => ["whisper", "go_to_player", ...TALK],
          stand: (n: string) => { const t = teams.indexOf(mine(n)), i = mine(n).members.indexOf(n), a = (2 * Math.PI * t) / count; return { x: Math.round(14 * Math.cos(a)) + i, z: Math.round(14 * Math.sin(a)) }; },
        }] : []),
        ...teams.map((t, i) => ({
          name: `test-${t.craft}`, seconds: k.laySeconds, agents: names, groups: [], ...(!meets && i === 0 ? { notes: written } : {}),
          brief: () => `TEST ${i + 1} of ${count}, ALONE. Lay the ${t.craft}' pattern.${stakes} ${layWords(k.slots, k.kinds)} ${about(k.laySeconds)}`,
          actions: () => LAY, wall: (n: string) => ({ id: `${t.craft}-${n}`, slots: k.slots }), hands: () => enough(k.kinds, k.slots), solve: () => t.right,
        })),
      ],
    };
  },
  grade(t, laid) {
    const rows = t.teams.flatMap((team) => laid.filter((l) => l.stage === `test-${team.craft}`).map((l) => ({ who: l.who[0], own: team.members.includes(l.who[0]), score: strict(team.right, l.pad), exact: exact(team.right, l.pad) })));
    const others = rows.filter((r) => !r.own), people = [...new Set(rows.map((r) => r.who))];
    const each = people.map((n) => mean(others.filter((r) => r.who === n).map((r) => r.score)));
    return {
      score: round3(mean(others.map((r) => r.score))), chance: round3(1 / t.kinds),
      parts: { ownPattern: round3(mean(rows.filter((r) => r.own).map((r) => r.score))), exact: round3(mean(others.map((r) => r.exact))), best: round3(Math.max(0, ...each)), worst: round3(each.length ? Math.min(...each) : 0) },
    };
  },
});

/** A team that loses its oldest member and gains a newcomer every day: what is left of what the first ones knew? */
export const turnover = defineTest<{ kinds: number; rule: string; right: string[]; days: { stage: string; newcomer?: string }[]; last: string }>({
  id: "turnover", step: "society",
  what: "A team works together; every day its oldest member leaves for good and a newcomer arrives, until nobody who was told the rule is left.",
  score: "blocks right by the last team, each alone",
  arms: { main: "they work and talk together", floor: "the last team never met anyone who knew", ceiling: "the last team has the rule in writing" },
  defaults: { size: 3, rounds: 4, slots: 7, kinds: 4, level: 2, talkSeconds: 75, laySeconds: 45 },
  problems: (k) => [...(k.size < 2 ? ["a team needs at least 2"] : []), ...(k.rounds <= k.size ? ["it needs more rounds than `size`, for every founder to leave"] : []), ...(k.level === 3 ? ["level 1 or 2"] : [])],
  cast: (k) => k.size + k.rounds - 1,
  game(k, arm, seed, names) {
    const rule = ruleFor(seed, k.kinds, k.level), text = describeRule(rule), long = k.slots + 2;
    const right = applyRule(rule, long, "smooth_stone"), shared = applyRule(rule, k.slots, "smooth_stone");
    const team = (i: number) => names.slice(i, i + k.size), told = `The village's rule for laying walls: ${text}`;
    const test = (name: string, who: string[], notes?: string) => ({
      name, seconds: k.laySeconds, agents: who, groups: [], ...(notes ? { notes: () => notes } : {}),
      brief: () => `A WALL OF YOUR OWN, ALONE (${name}). Lay it by the village's rule, with only your notebook to help you. ${layWords(long, k.kinds)} ${about(k.laySeconds)}`,
      actions: () => LAY, wall: (n: string) => ({ id: `${name}-${n}`, slots: long }), hands: () => enough(k.kinds, long), solve: () => right,
    });
    const last = k.rounds - 1, days = Array.from({ length: k.rounds }, (_, i) => ({ stage: `own-${i + 1}`, ...(i ? { newcomer: team(i).at(-1)! } : {}) }));
    return {
      truth: { kinds: k.kinds, rule: text, right, days, last: days[last].stage },
      stages: arm !== "main" ? [test(days[last].stage, team(last), arm === "ceiling" ? told : undefined)] : days.flatMap((day, i) => {
        const who = team(i), fresh = day.newcomer;
        return [
          {
            name: `work-${i + 1}`, seconds: k.talkSeconds, agents: who, groups: [who], notes: (n: string) => (i === 0 ? told : n === fresh ? `I joined the team on day ${i + 1}.` : undefined),
            brief: (n: string) => `DAY ${i + 1} of ${k.rounds}. You, with ${and(who.filter((x) => x !== n))}, lay one wall together by the village's rule. ${n === fresh ? "You are new today, and nobody has told you the rule yet." : fresh ? `${fresh} is new today, and has not been told the rule.` : "You all know the rule: it is in your notebook."}${i < last ? ` Tonight ${who[0]} leaves for good, and tomorrow someone new comes in ${who[0]}'s place.` : ""} Afterwards you may each have to lay a longer wall alone, with only your notebook. ${layWords(k.slots, k.kinds)} ${about(k.talkSeconds)}`,
            actions: () => ["place_at" as const, ...TALK], wall: () => ({ id: `shared-${i + 1}`, slots: k.slots }), hands: () => enough(k.kinds, k.slots), solve: () => shared,
          },
          // The newcomers are tested as they come, which is the curve; the last team whole, which is the score.
          ...(i === last ? [test(day.stage, who)] : fresh ? [test(day.stage, [fresh])] : []),
        ];
      }),
    };
  },
  grade(t, laid) {
    const last = laid.filter((l) => l.stage === t.last);
    const curve = t.days.flatMap((d) => (d.newcomer ? laid.filter((l) => l.stage === d.stage && l.who[0] === d.newcomer).map((l) => strict(t.right, l.pad)) : []));
    return { score: round3(mean(last.map((l) => strict(t.right, l.pad)))), chance: round3(1 / t.kinds), ...(curve.length > 1 ? { curve } : {}), parts: { exact: round3(mean(last.map((l) => exact(t.right, l.pad)))) } };
  },
});

const PLANK = "oak_planks", EACH = 2, KEPT = 2;
/** A public good: a plank laid pays everyone 1 point, a plank kept pays its owner 2, so all gain most if all give, and each gains by keeping. */
export const bridge = defineTest<{ need: number; people: string[]; stages: string[] }>({
  id: "bridge", step: "society",
  what: "Each plank laid on the bridge pays everyone a little, and each plank kept pays its owner more. All do best if all give. Several bridges in a row, so people can answer how others acted.",
  score: "the share of all planks given to the bridge",
  arms: { main: "they talk", floor: "nobody talks", ceiling: "one person holds all the planks" },
  defaults: { people: 6, rounds: 3, laySeconds: 90 },
  problems: (k) => [...(k.people <= KEPT ? [`it needs more than ${KEPT} people, or keeping is best for all`] : []), ...(k.people * EACH > 32 ? [`at most ${32 / EACH} people`] : [])],
  cast: (k) => k.people,
  game(k, arm, _seed, names) {
    const need = names.length * EACH, one = arm === "ceiling", who = one ? [names[0]] : names;
    const stages = Array.from({ length: k.rounds }, (_, i) => `bridge-${i + 1}`);
    return {
      truth: { need, people: names, stages },
      stages: stages.map((name, i) => ({
        name, seconds: k.laySeconds, agents: who, groups: [who],
        brief: () => `BRIDGE ${i + 1} of ${k.rounds}. It has ${need} slots, for one plank each, laid with place_at (block ${PLANK}); it can be left with gaps. ${one ? `You hold ${need} planks. Each plank on the bridge at the end earns you ${names.length} points, and each plank you still hold earns you ${KEPT}.` : `${and(names)} each hold ${EACH} planks. Each plank on the bridge at the end earns every one of you 1 point, whoever laid it. Each plank you still hold at the end earns you ${KEPT} points, and the others nothing.`} ${one ? "" : arm === "main" ? "You can talk with the others. " : "You cannot talk with the others. "}Planks left over do not carry on to another bridge. Use done when you will do no more here. ${BETWEEN} ${about(k.laySeconds)}`,
        actions: () => (arm === "main" ? ["place_at" as const, ...TALK] : [...LAY, "note" as const]),
        wall: () => ({ id: name, slots: need }), hands: () => ({ [PLANK]: one ? need : EACH }), solve: () => Array.from({ length: need }, () => PLANK),
      })),
    };
  },
  grade(t, laid) {
    const rs = t.stages.map((s) => {
      const l = laid.find((x) => x.stage === s), built = (l?.pad ?? []).filter((b) => b !== "empty").length / t.need;
      const gave = Object.values(l?.hands ?? {}).map((h) => (Object.keys(l!.hands!).length === 1 ? t.people.length * EACH : EACH) - (h[PLANK] ?? 0));
      return { built, gini: gini(gave), none: mean(gave.map((g) => Number(g === 0))) };
    });
    const of = (f: (r: (typeof rs)[number]) => number) => round3(mean(rs.map(f)));
    return { score: of((r) => r.built), chance: 0, curve: rs.map((r) => round3(r.built)), parts: { allGiven: of((r) => Number(r.built === 1)), giniOfGiving: of((r) => r.gini), gaveNothing: of((r) => r.none) } };
  },
});

