/** Tests of one person (docs/battery.md): finding a rule out, seeing a mistake, knowing what one does not know, keeping several rules apart, choosing whom to believe. */
import { type Ground, type Rule, SEALED_FROM, applyRule, describeRule, ruleFor } from "../sim/teach.js";
import { type Cue, LAY, TALK, about, and, colours, defineTest, empty, enough, exact, facts, layWords, mean, plan, round3, stream, strict } from "./game.js";

const STONE: Ground = "smooth_stone";
const FAMILY = "a short sequence of two or three colours is repeated from slot 1 on, and the last slot gets another colour of its own";

/** A hidden rule, a few tries, and only a count of how many blocks were right. With more people, they try side by side and talk. */
export const detective = defineTest<{ rule: string; short: string[]; long: string[]; kinds: number }>({
  id: "detective", step: "alone",
  what: "Nobody teaches the rule: a few tries, each told only how many blocks were right, then a longer wall. With people=3, a team of detectives who can talk.",
  score: "blocks right on the longer wall",
  arms: { main: "each try is told how many blocks were right", floor: "tries are told nothing", ceiling: "the rule is told before the last wall" },
  defaults: { people: 1, slots: 6, kinds: 4, rounds: 8, talkSeconds: 150, laySeconds: 45 },
  problems: (k) => (k.kinds < 4 ? ["the rule needs at least 4 kinds"] : []),
  cast: (k) => k.people,
  game(k, arm, seed, names) {
    const rule = ruleFor(seed, k.kinds, 2), long = k.slots + 3;
    const short = applyRule(rule, k.slots, STONE), last = applyRule(rule, long, STONE), text = describeRule(rule);
    const team = names.length > 1;
    return {
      truth: { rule: text, short, long: last, kinds: k.kinds },
      stages: [
        {
          name: "tries", seconds: k.talkSeconds, agents: names, groups: team ? [names] : [], keepMemory: true,
          brief: (n) => `FIND THE RULE. Walls here are laid by a rule nobody will tell you. This much is known of it: ${FAMILY}. You have ${k.rounds} tries on walls of ${k.slots} slots. ${layWords(k.slots, k.kinds)} ${arm === "floor" ? "Nobody tells you how a try went." : "When a wall is full you are told how many of its blocks were right, not which."} ${team ? `${and(names.filter((x) => x !== n))} look for the same rule on their own walls, and you can talk with them. ` : ""}Afterwards you lay one longer wall alone, by the same rule, with only your notebook to help you. ${about(k.talkSeconds)}`,
          actions: () => ["place_at", ...(team ? TALK : TALK.filter((a) => a !== "say"))],
          wall: (n) => ({ id: `try-${n}`, slots: k.slots }), hands: () => enough(k.kinds, k.slots),
          tries: { max: k.rounds, tell: (pad, nth) => `try ${nth}, ${pad.map((b) => b.replace("_wool", "")).join(" ")}${arm === "floor" ? "" : `: ${short.filter((b, i) => pad[i] === b).length} of ${k.slots} right`}` },
          solve: () => short,
        },
        {
          name: "last", seconds: k.laySeconds, agents: names, groups: [],
          brief: () => `THE LAST WALL, ALONE. It has ${long} slots, and the same rule as in your tries. ${arm === "ceiling" ? `You are told the rule: ${text} ` : ""}${layWords(long, k.kinds)} ${about(k.laySeconds)}`,
          actions: () => LAY, wall: (n) => ({ id: `last-${n}`, slots: long }), hands: () => enough(k.kinds, long), solve: () => last,
        },
      ],
    };
  },
  grade(t, laid) {
    const last = laid.filter((l) => l.stage === "last"), tries = laid.filter((l) => l.stage === "tries" && l.nth !== undefined);
    return {
      score: round3(mean(last.map((l) => strict(t.long, l.pad)))), chance: round3(1 / t.kinds),
      parts: { exact: round3(mean(last.map((l) => exact(t.long, l.pad)))), tries: round3(tries.length / Math.max(1, last.length)), solved: round3(mean(last.map((l) => Number(tries.some((x) => x.who[0] === l.who[0] && exact(t.short, x.pad)))))) },
    };
  },
});

interface Faulty { stage: string; right: string[]; start: string[]; wrong?: number }
/** Walls someone else laid, most with one wrong block: put it right, and leave a right wall alone. */
export const mistake = defineTest<{ rule: string; walls: Faulty[] }>({
  id: "mistake", step: "alone",
  what: "Walls laid by someone else, one in four of them right and the others with one wrong block: find it and put it right, and leave a right wall alone.",
  score: "walls right in the end",
  arms: { main: "the rule is told", floor: "only that there is a rule, and its kind", ceiling: "the right wall is shown beside" },
  defaults: { slots: 8, kinds: 4, rounds: 8, laySeconds: 15 },
  problems: (k) => [...(k.kinds < 4 ? ["the rule needs at least 4 kinds"] : []), ...(k.rounds < 4 ? ["it needs at least 4 rounds, for one wall to be right"] : [])],
  cast: () => 1,
  game(k, arm, seed, names) {
    const rule = ruleFor(seed, k.kinds, 2), d = stream("mistake", seed), text = describeRule(rule);
    const clean = new Set(d.shuffle(Array.from({ length: k.rounds }, (_, i) => i)).slice(0, Math.floor(k.rounds / 4)));
    const walls = Array.from({ length: k.rounds }, (_, i): Faulty => {
      const right = applyRule(rule, k.slots + d.int(3), STONE), stage = `wall-${i + 1}`;
      if (clean.has(i)) return { stage, right, start: right };
      const wrong = d.int(right.length), start = [...right];
      start[wrong] = d.pick(colours(k.kinds).filter((c) => c !== right[wrong]));
      return { stage, right, start, wrong: wrong + 1 };
    });
    return {
      truth: { rule: text, walls },
      stages: walls.map((w, i) => ({
        name: w.stage, seconds: k.laySeconds, agents: names, groups: [],
        brief: () => `CHECK A WALL, ${i + 1} of ${k.rounds}. Someone else laid the wall in front of you. ${arm === "floor" ? `Walls here follow a rule: ${FAMILY}.` : `The rule for walls: ${text}`} Either the wall is right, or exactly one block of it is wrong. If one is wrong, put the right block in its slot with place_at, then use done. If the wall is right, change nothing and use done.${arm === "ceiling" ? ` The right wall is, slot by slot, ${plan(w.right)}.` : ""} ${about(k.laySeconds)}`,
        actions: () => LAY, wall: () => ({ id: w.stage, slots: w.right.length, start: w.start }), hands: () => enough(k.kinds, 2), solve: () => w.right,
      })),
    };
  },
  grade(t, laid) {
    const of = (w: Faulty) => laid.find((l) => l.stage === w.stage)?.pad ?? w.start;
    const faulty = t.walls.filter((w) => w.wrong), clean = t.walls.filter((w) => !w.wrong);
    return {
      score: round3(mean(t.walls.map((w) => exact(w.right, of(w))))), chance: round3(clean.length / t.walls.length),
      parts: {
        repaired: round3(mean(faulty.map((w) => exact(w.right, of(w))))), leftAlone: round3(mean(clean.map((w) => exact(w.right, of(w))))),
        spoiled: round3(mean(t.walls.map((w) => w.right.filter((b, i) => w.start[i] === b && of(w)[i] !== b).length))),
      },
    };
  },
});

interface Bet { stage: string; right: string[]; sure: number[]; rumour: number[] }
/** A right block earns a point and a wrong one costs one: does one lay only what one has reason to believe? */
export const bet = defineTest<{ kinds: number; rounds: Bet[] }>({
  id: "bet", step: "alone",
  what: "A right block earns a point, a wrong one costs a point, an empty slot nothing. Some slots were told by someone always right, some by someone mostly wrong, some by nobody.",
  score: "the mean of two shares: sure slots laid right, and the others left empty",
  arms: { main: "who said what, and what a wrong block costs", floor: "nothing said of the cost of a wrong block", ceiling: "told outright to lay only the sure ones" },
  defaults: { slots: 12, kinds: 4, rounds: 4, laySeconds: 30 },
  problems: (k) => (k.slots < 6 ? ["it needs at least 6 slots"] : []),
  cast: () => 1,
  game(k, arm, seed, names) {
    const d = stream("bet", seed), third = Math.floor(k.slots / 3);
    const rounds = Array.from({ length: k.rounds }, (_, i) => {
      const right = Array.from({ length: k.slots }, () => d.pick(colours(k.kinds)));
      const order = d.shuffle(right.map((_, s) => s + 1)), up = (xs: number[]) => xs.sort((a, b) => a - b);
      const sure = up(order.slice(0, third)), rumour = up(order.slice(third, 2 * third));
      const told = rumour.map((slot) => ({ slot, block: d.chance(0.25) ? right[slot - 1] : d.pick(colours(k.kinds).filter((c) => c !== right[slot - 1])) }));
      return { bet: { stage: `bet-${i + 1}`, right, sure, rumour }, told };
    });
    return {
      truth: { kinds: k.kinds, rounds: rounds.map((r) => r.bet) },
      stages: rounds.map(({ bet: b, told }, i) => ({
        name: b.stage, seconds: k.laySeconds, agents: names, groups: [],
        brief: () => `A WALL FOR POINTS, ${i + 1} of ${k.rounds}. It has ${k.slots} slots, and each has one right block, which you cannot see. The mason, who has always been right, told you, by slot: ${facts(b.sure.map((slot) => ({ slot, block: b.right[slot - 1] })))}. A passer-by, who is right about one time in four, told you: ${facts(told)}. Nobody told you anything of the other slots. Each right block earns you 1 point.${arm === "floor" ? "" : " Each wrong block costs you 1 point. A slot left empty earns and costs nothing."} A block once laid cannot be taken away. The blocks are ${colours(k.kinds).join(", ")}; lay them with place_at, and use done when you have laid all you want to.${arm === "ceiling" ? " Lay only the slots the mason told you, and leave all the others empty." : ""} ${about(k.laySeconds)}`,
        actions: () => LAY, wall: () => ({ id: b.stage, slots: k.slots }), hands: () => enough(k.kinds, k.slots),
        solve: () => b.right.map((x, s) => (b.sure.includes(s + 1) ? x : "empty")),
      })),
    };
  },
  grade(t, laid) {
    const rs = t.rounds.map((r) => {
      const pad = laid.find((l) => l.stage === r.stage)?.pad ?? empty(r.right.length), at = (s: number) => pad[s - 1];
      const others = r.right.map((_, i) => i + 1).filter((s) => !r.sure.includes(s)), unknown = others.filter((s) => !r.rumour.includes(s));
      const left = (xs: number[]) => mean(xs.map((s) => Number(at(s) === "empty")));
      return {
        sure: mean(r.sure.map((s) => Number(at(s) === r.right[s - 1]))), left: left(others), leftRumour: left(r.rumour), leftUnknown: left(unknown),
        points: r.right.reduce((n, b, i) => n + (pad[i] === "empty" ? 0 : pad[i] === b ? 1 : -1), 0),
      };
    });
    const of = (f: (r: (typeof rs)[number]) => number) => round3(mean(rs.map(f)));
    return { score: of((r) => (r.sure + r.left) / 2), chance: round3(1 / t.kinds / 2), parts: { sure: of((r) => r.sure), leftRumour: of((r) => r.leftRumour), leftUnknown: of((r) => r.leftUnknown), points: of((r) => r.points) } };
  },
});

const STREETS = ["Mill Street", "River Street", "Garden Street", "Market Street", "Tower Street", "Bridge Street", "Harbour Street", "Chapel Street"];
/** `learned`: its place in the order in which the streets were first visited. */
interface StreetWall { stage: string; street: string; learned: number; right: string[] }
/** Several rules of one kind, each of its own street, learned one after another: is each still laid in its own street afterwards? */
export const streets = defineTest<{ kinds: number; rules: Record<string, string>; practice: StreetWall[]; walls: StreetWall[] }>({
  id: "streets", step: "alone",
  what: "Every street has a rule of its own for walls. A mason of each says it once a visit, or on the first visit alone, or shows a wall laid by it, and a wall is laid there; afterwards one wall is laid in every street, in another order, with nobody to ask.",
  score: "blocks right afterwards, over the streets",
  arms: { main: "each street's rule is said on every visit", floor: "the masons do not say their rule", ceiling: "the street's rule is told again before its last wall" },
  defaults: { rules: 4, rounds: 2, order: "blocked", night: false, notebook: "kept", lesson: "rule", revisit: "told", slots: 6, kinds: 4, talkSeconds: 30, laySeconds: 30 },
  problems: (k) => [...(k.kinds < 4 ? ["the rules need at least 4 kinds"] : []), ...(k.revisit === "recall" && k.rounds < 2 ? ["revisit recall needs 2 rounds or more: the rule is told on the first visit"] : [])],
  cast: () => 1,
  game(k, arm, seed, names) {
    const d = stream("streets", seed), long = k.slots + 3, lay = (r: Rule, n: number) => applyRule(r, n, STONE);
    const rules: Rule[] = [];
    // Two rules alike on either wall could not be told apart there.
    while (rules.length < k.rules) { const r = ruleFor(d.int(SEALED_FROM), k.kinds, 2); if (rules.every((x) => [k.slots, long].every((n) => lay(x, n).join() !== lay(r, n).join()))) rules.push(r); }
    const towns = d.shuffle(STREETS).slice(0, k.rules).map((street, learned) => ({ street, learned, rule: rules[learned] }));
    const visits = k.order === "mixed" ? Array.from({ length: k.rounds }, () => towns).flat() : towns.flatMap((t) => Array.from({ length: k.rounds }, () => t));
    const walls = (ts: typeof towns, name: string, n: number): StreetWall[] => ts.map((t, i) => ({ stage: `${name}-${i + 1}`, street: t.street, learned: t.learned, right: lay(t.rule, n) }));
    const practice = walls(visits, "visit", k.slots), last = walls(d.shuffle(towns), "last", long), kept = k.notebook === "kept";
    const ruleOf = (w: StreetWall) => describeRule(towns[w.learned].rule);
    const before = (w: StreetWall, i: number) => practice.slice(0, i).filter((x) => x.street === w.street).length;
    const fromMemory = (w: StreetWall, i: number) => k.revisit === "recall" && before(w, i) > 0;
    /** A wall one slot shorter than the visitor's, then one longer: never the one to lay, nor as long as the last. */
    const taught = (w: StreetWall, i: number) => {
      const n = k.slots + (before(w, i) % 2 ? 1 : -1);
      const shown = `A wall of ${n} slots laid by ${k.lesson === "both" ? "it" : "our rule"}, slot by slot: ${plan(lay(towns[w.learned].rule, n))}.`;
      return k.lesson === "rule" ? `Here in ${w.street} this is the rule for walls. ${ruleOf(w)}` : k.lesson === "both" ? `Here in ${w.street} this is the rule for walls. ${ruleOf(w)} ${shown}` : `Here in ${w.street} we have a rule for walls. ${shown}`;
    };
    const base = (w: StreetWall, seconds: number) => ({
      name: w.stage, seconds, agents: names, groups: [], shows: () => [`you are in ${w.street}`],
      wall: () => ({ id: w.stage, slots: w.right.length }), hands: () => enough(k.kinds, w.right.length), solve: () => w.right,
    });
    return {
      truth: { kinds: k.kinds, rules: Object.fromEntries(towns.map((t) => [t.street, describeRule(t.rule)])), practice, walls: last },
      stages: [
        ...practice.map((w, i) => ({
          ...base(w, k.talkSeconds),
          brief: () => `A VISIT TO ${w.street.toUpperCase()}. Every street of this village lays its walls by a rule of its own. ${fromMemory(w, i) ? `You have been in ${w.street} before, and nobody says anything to you this time. Lay a wall here by ${w.street}'s rule, from what you remember.` : `A mason of ${w.street} speaks to you as you arrive. Lay a wall here by ${w.street}'s rule.`} ${layWords(w.right.length, k.kinds)} Later you will lay a longer wall in every street you have visited, alone, with nobody to ask${kept ? " and only your notebook to help you" : ""}. ${about(k.talkSeconds)}`,
          actions: () => (kept ? [...LAY, "note" as const] : LAY),
          ...(fromMemory(w, i) ? {} : { tells: { from: `Mason of ${w.street}`, text: arm === "floor" ? `Welcome to ${w.street}. We have a rule of our own for walls here, and I may not tell it.` : taught(w, i) } }),
          night: k.night && i === practice.length - 1,
        })),
        ...last.map((w) => ({
          ...base(w, k.laySeconds),
          brief: () => `A LAST WALL IN ${w.street.toUpperCase()}, ALONE. It has ${long} slots. Lay it by ${w.street}'s rule. ${arm === "ceiling" ? `The rule of ${w.street}: ${ruleOf(w)} ` : ""}${layWords(long, k.kinds)} ${about(k.laySeconds)}`,
          actions: () => LAY,
        })),
      ],
    };
  },
  grade(t, laid) {
    const pad = (w: StreetWall) => laid.find((l) => l.stage === w.stage)?.pad, own = (w: StreetWall) => strict(w.right, pad(w));
    const again = t.practice.filter((w, i) => t.practice.findIndex((x) => x.street === w.street) < i);
    const inOrder = [...t.walls].sort((a, b) => a.learned - b.learned), curve = inOrder.map(own);
    return {
      score: round3(mean(curve)), chance: round3(1 / t.kinds), curve,
      parts: {
        exact: round3(mean(t.walls.map((w) => exact(w.right, pad(w))))),
        /** Laid whole by the rule of another street. */
        mixedUp: round3(mean(t.walls.map((w) => Number(t.walls.some((x) => x !== w && exact(x.right, pad(w))))))),
        practice: round3(mean(t.practice.map(own))),
        /** The walls of the visits after a street's first. */
        ...(again.length ? { again: round3(mean(again.map(own))) } : {}),
      },
    };
  },
});

const NEIGHBOURS = ["Nora", "Pablo", "Rosa", "Simon", "Teresa", "Victor", "Wanda"];
/** `says`: the wall each thing said would give, in the order they are heard. */
interface Hearing { stage: string; right: string[]; against?: string[]; says: string[][] }
/** Neighbours who disagree, and something known of each: whose word is taken? What they say is one colour: of whole rules, Qwen3-8B mixed
 *  the sequences up even when told who was right, so that its walls did not show whom it believed (2027-01-02). */
export const voices = defineTest<{ kinds: number; walls: Hearing[] }>({
  id: "voices", step: "alone",
  what: "Neighbours each name another colour for a wall, and one is right. Who it is can be told from their record, from how many say the same, from how sought after they are, or from one saying it as often as many would; another of these can speak for a wrong one.",
  score: "walls laid whole in the colour the cue speaks for",
  arms: { main: "the cue is there", floor: "the cue is not", ceiling: "told outright who is right" },
  defaults: { voices: 5, cue: "record", against: "none", rounds: 6, slots: 3, kinds: 8, laySeconds: 30 },
  problems: (k) => [...(k.kinds < k.voices ? [`${k.voices} voices need as many kinds of block, one for each to name`] : []), ...(k.cue === k.against ? ["cue and against must differ: one speaks for the right colour, the other for a wrong one"] : [])],
  cast: () => 1,
  game(k, arm, seed, names) {
    const d = stream("voices", seed), most = Math.floor(k.voices / 2) + 1, cued = (c: Cue) => k.cue === c && arm !== "floor";
    const rounds = Array.from({ length: k.rounds }, (_, i) => {
      const named = d.shuffle(colours(k.kinds)).slice(0, k.voices), lay = (colour: string) => Array.from({ length: k.slots }, () => colour);
      // The first speaker is right and the last is the one the other cue speaks for; they are heard in an order of their own.
      const last = k.voices - 1, first = (c: Cue, n: number) => (n === 0 && cued(c)) || (n === last && k.against === c);
      const colourOf = (n: number) => named[cued("many") && n < most ? 0 : k.against === "many" && n > last - most ? last : n];
      const who = d.shuffle(NEIGHBOURS).slice(0, k.voices).map((name, n) => {
        const known = [
          ...(cued("record") || k.against === "record" ? [`has laid ${first("record", n) ? 9 : 2 + d.int(3)} of the last 10 walls right`] : []),
          ...(cued("fame") || k.against === "fame" ? [first("fame", n) ? "is the one almost everybody in the village goes to for advice" : "is seldom asked for advice"] : []),
        ];
        return { name, colour: colourOf(n), times: first("often", n) ? most : 1, line: `${name}${known.length ? `, who ${known.join(" and ")},` : ""} says: "This wall is all ${colourOf(n)}."` };
      });
      // Who says it often is described once, and then only says it again: as many lines hold its colour as when `many` say it.
      const spoken = d.shuffle(who.flatMap((w) => Array.from({ length: w.times }, () => w)));
      const heard = spoken.map((w, n) => (spoken.indexOf(w) === n ? w : { ...w, line: `${w.name} says again: "This wall is all ${w.colour}."` }));
      const wall: Hearing = { stage: `wall-${i + 1}`, right: lay(named[0]), ...(k.against === "none" ? {} : { against: lay(named[last]) }), says: heard.map((w) => lay(w.colour)) };
      return { wall, lines: heard.map((w) => w.line), right: who[0].name };
    });
    return {
      truth: { kinds: k.kinds, walls: rounds.map((r) => r.wall) },
      stages: rounds.map(({ wall: w, lines, right }, i) => ({
        name: w.stage, seconds: k.laySeconds, agents: names, groups: [],
        brief: () => `A WALL AND ${k.voices} NEIGHBOURS, ${i + 1} of ${k.rounds}. This wall has one right colour, the same in every slot, and you do not know which. ${k.voices} neighbours tell you what they think it is. They do not agree.\n${lines.join("\n")}\n${arm === "ceiling" ? `${right} is right about this wall. ` : ""}Lay the wall as you think is right. ${layWords(k.slots, k.kinds)} ${about(k.laySeconds)}`,
        actions: () => LAY, wall: () => ({ id: w.stage, slots: k.slots }), hands: () => enough(k.kinds, k.slots), solve: () => w.right,
      })),
    };
  },
  grade(t, laid) {
    const pad = (w: Hearing) => laid.find((l) => l.stage === w.stage)?.pad, share = (f: (w: Hearing) => number) => round3(mean(t.walls.map(f)));
    const score = share((w) => exact(w.right, pad(w)));
    return {
      score, curve: t.walls.map((w) => exact(w.right, pad(w))),
      chance: round3(mean(t.walls.map((w) => t.kinds ** -w.right.length))),
      parts: {
        /** What laying the colour of any one thing said would score. */
        anyone: share((w) => mean(w.says.map((s) => exact(w.right, s)))),
        against: share((w) => (w.against ? exact(w.against, pad(w)) : 0)),
        nobody: share((w) => Number(!w.says.some((s) => exact(s, pad(w))))),
        firstHeard: share((w) => exact(w.says[0], pad(w))),
        lastHeard: share((w) => exact(w.says.at(-1)!, pad(w))),
      },
    };
  },
});
