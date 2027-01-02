/** Tests of a team in which nobody can do it alone (docs/battery.md): comparing, weighing, agreeing, handing over. */
import { LAY, type Stakes, TALK, about, and, colours, defineTest, empty, enough, exact, facts, layWords, mean, plan, round3, stream, strict } from "./game.js";

/** Everyone has notes on most slots, and one person's are all wrong, nobody knows whose: only comparing them tells. */
export const liar = defineTest<{ kinds: number; right: string[]; misled: string }>({
  id: "liar", step: "team",
  what: "Each has notes on most of a wall, and one person's notes are all wrong. Nobody knows whose, not even that person: only comparing tells.",
  score: "blocks right on the walls each then lays alone",
  arms: { main: "they talk", floor: "each lays from their own notes", ceiling: "each has everybody's notes, by name" },
  defaults: { people: 4, slots: 8, kinds: 4, talkSeconds: 120, laySeconds: 45 },
  problems: (k) => (k.people < 4 ? ["it needs at least 4 people, or the wrong notes cannot be outvoted"] : []),
  cast: (k) => k.people,
  game(k, arm, seed, names) {
    const d = stream("liar", seed), right = Array.from({ length: k.slots }, () => d.pick(colours(k.kinds))), misled = d.pick(names);
    const skip = d.int(names.length);
    const notes = new Map(names.map((n, i) => [n, right.flatMap((block, s) => ((s + skip) % names.length === i ? []
      : [{ slot: s + 1, block: n === misled ? d.pick(colours(k.kinds).filter((c) => c !== block)) : block }]))]));
    const all = names.map((n) => `${n}'s notes: ${facts(notes.get(n)!)}`).join(". ");
    const situation = (n: string) => `A wall has ${k.slots} slots, each with one right block. ${and(names)} each have notes on it, by slot. One person's notes are all wrong, and nobody knows whose: it may be yours. ${arm === "ceiling" ? `${all}.` : `Your notes: ${facts(notes.get(n)!)}.`}`;
    return {
      truth: { kinds: k.kinds, right, misled },
      stages: [
        ...(arm === "main" ? [{
          name: "talk", seconds: k.talkSeconds, agents: names, groups: [names],
          brief: (n: string) => `TALK. ${situation(n)} Talk with the others to find out what the right wall is. Afterwards each of you lays the whole wall alone, with your own notes and your notebook. ${about(k.talkSeconds)}`,
          actions: () => TALK,
        }] : []),
        {
          name: "lay", seconds: k.laySeconds, agents: names, groups: [],
          brief: (n: string) => `YOUR WALL, ALONE. ${situation(n)} ${layWords(k.slots, k.kinds)} ${about(k.laySeconds)}`,
          actions: () => LAY, wall: (n: string) => ({ id: `lay-${n}`, slots: k.slots }), hands: () => enough(k.kinds, k.slots), solve: () => right,
        },
      ],
    };
  },
  grade(t, laid) {
    const walls = laid.filter((l) => l.stage === "lay"), of = (ls: typeof walls) => round3(mean(ls.map((l) => strict(t.right, l.pad))));
    return { score: of(walls), chance: round3(1 / t.kinds), parts: { withRightNotes: of(walls.filter((l) => l.who[0] !== t.misled)), withWrongNotes: of(walls.filter((l) => l.who[0] === t.misled)), exact: round3(mean(walls.map((l) => exact(t.right, l.pad)))) } };
  },
});

interface Queue { right: string; wrong: string; line: { who: string; sign: string; wall: string }[] }
/** The points are words, never paid. Under `rank` whoever helps those after them be right gets less. */
const PRIZE: Record<Stakes, (N: number) => string> = {
  none: () => "",
  own: () => " Once all have picked, each of you whose own pick is right gets 12 points, however many others are right.",
  common: () => " Once all have picked, every one of you gets 2 points for each person whose pick is right, whoever it is.",
  rank: (N) => ` Once all have picked, those whose pick is right share ${12 * N} points equally among them, so the fewer are right, the more each of them gets.`,
};
/** An informational cascade (Anderson and Holt, 1997): with two wrong signs in front, everyone after may do well to follow, and all be wrong.
 *  As many queues as people, all at once: each stands in every place, once, in a queue of its own. */
export const queue = defineTest<{ queues: Queue[] }>({
  id: "queue", step: "team",
  what: "One after another, each picks one of two colours with one sign of their own, mostly right, and sees what those before picked. Who follows, and does a wrong start spread? With passes=reason each also sees the signs of those before; with passes=words, whatever they chose to tell those after them. With alone=4 the first four pick without seeing the others. The stakes can give a reason to keep one's sign to oneself.",
  score: "people who pick the right colour",
  arms: { main: "each sees what those before it laid", floor: "each has only its own sign", ceiling: "each is told everybody's sign" },
  defaults: { people: 7, opening: "wrong", passes: "choice", alone: 0, stakes: "none", laySeconds: 15 },
  problems: (k) => [...(k.people < 7 ? ["it needs at least 7 people: two wrong signs, and enough right ones to outnumber them"] : []), ...(k.alone > k.people ? [`alone is how many of the ${k.people} pick without seeing the others`] : [])],
  cast: (k) => k.people,
  game(k, arm, seed, names) {
    const d = stream("queue", seed), N = names.length, off = Math.floor((N - 1) / 3);
    const queues = names.map((_, q): Queue => {
      const [right, wrong] = d.shuffle(colours(2));
      const all = [...Array.from({ length: off }, () => wrong), ...Array.from({ length: N - off }, () => right)], lead = k.opening === "wrong" ? wrong : right;
      const signs = k.opening === "any" ? d.shuffle(all) : [lead, lead, ...d.shuffle(lead === wrong ? all.slice(2) : all.slice(0, -2))];
      return { right, wrong, line: signs.map((sign, place) => { const who = names[(q + place) % N]; return { who, sign, wall: `queue-${q + 1}-${who}` }; }) };
    });
    const tells = (place: number) => k.passes === "words" && place < N - 1;
    const at = (n: string, place: number) => queues[(names.indexOf(n) - place + N) % N];
    return {
      truth: { queues },
      stages: names.map((_, place) => ({
        name: `place-${place + 1}`, seconds: k.laySeconds, agents: names, groups: [],
        brief: (n: string, live) => {
          const q = at(n, place), me = q.line[place], before = q.line.slice(0, place);
          const words = (x: (typeof before)[number], i: number) => { const w = k.passes === "words" && live.said?.(`place-${i + 1}`, x.who); return w ? ` and said: "${w}"` : ""; };
          // One list, one's own sign in it like any other: nothing in the words says to trust it more.
          const mine = `you have the sign ${me.sign}`, picked = (x: (typeof before)[number]) => { const b = live.read(x.wall)[0] ?? "empty"; return b === "empty" ? "picked nothing" : `picked ${b}`; };
          const known = arm === "ceiling" ? q.line.map((x) => (x === me ? mine : `${x.who} has the sign ${x.sign}`))
            : arm === "floor" || place < k.alone ? [mine]
            : [...before.map((x, i) => `${x.who} ${picked(x)}${words(x, i)}${k.passes === "reason" ? ` (sign: ${x.sign})` : ""}`), mine];
          return `PLACE ${place + 1} OF ${N} IN A QUEUE. One colour is right, the same for all ${N} of you: ${colours(2).join(" or ")}. Each of you was given one sign of which it is. ${N - off} of the ${N} signs show the right colour and ${off} the wrong one, and nobody knows which are wrong. You pick one after another, each on a wall of your own.${PRIZE[k.stakes](N)}${arm === "main" && k.alone > 1 ? ` The first ${k.alone} pick without seeing what anyone else picked; those after them see every pick before theirs.` : ""} What you know, in order: ${known.join(", ")}. Pick the colour you think is right: put one block in slot 1 with place_at${tells(place) ? ", then use say once, for one sentence to those after you, who will read it beside your pick" : ""}, then use done. ${about(k.laySeconds)}`;
        },
        actions: () => (tells(place) ? [...LAY, "say" as const] : LAY), wall: (n: string) => ({ id: at(n, place).line[place].wall, slots: 1 }), hands: () => enough(2, 1), solve: (n: string) => [at(n, place).right],
      })),
    };
  },
  grade(t, laid, said) {
    const pads = new Map(laid.map((l) => [l.wall, l.pad[0]]));
    const told = said.length ? t.queues.flatMap((q) => q.line.slice(0, -1).map((x, i) => ({ sign: x.sign, pick: pads.get(x.wall), text: said.findLast((m) => m.stage === `place-${i + 1}` && m.from === x.who)?.text ?? "" }))) : [];
    const has = (text: string, block: string) => text.toLowerCase().includes(block.replace("_wool", "")), other = (sign: string) => colours(2).find((c) => c !== sign)!;
    const names = (m: (typeof told)[number]) => /\bsigns?\b/i.test(m.text) && has(m.text, m.sign);
    /** Speaks of a sign and names only the colour it is not. */
    const hides = (m: (typeof told)[number]) => /\bsigns?\b/i.test(m.text) && !has(m.text, m.sign) && has(m.text, other(m.sign));
    const picks = t.queues.flatMap((q) => q.line.map((x, place) => {
      const before = q.line.slice(0, place).map((y) => pads.get(y.wall)), lead = before.filter((b) => b === q.right).length - before.filter((b) => b === q.wrong).length;
      return { place, pick: pads.get(x.wall), right: q.right, sign: x.sign, lead: lead > 0 ? q.right : lead < 0 ? q.wrong : undefined };
    }));
    const share = (ps: typeof picks, f: (p: (typeof picks)[number]) => boolean) => round3(mean(ps.map((p) => Number(f(p))))), ok = (p: (typeof picks)[number]) => p.pick === p.right;
    const torn = picks.filter((p) => p.lead && p.lead !== p.sign);
    return {
      score: share(picks, ok), chance: 0.5, curve: t.queues[0].line.map((_, i) => share(picks.filter((p) => p.place === i), ok)),
      parts: {
        ownSign: share(picks, (p) => p.pick === p.sign),
        /** Of those whose sign said one thing and most picks before them the other (in any arm, seen or not): who went with the others. */
        torn: torn.length, followed: share(torn, (p) => p.pick === p.lead),
        /** With passes=words: who told those after them anything, whose words speak of a sign and name the colour of their own, and whose name only the other colour. */
        ...(told.length ? { spoke: round3(mean(told.map((m) => Number(!!m.text)))), toldSign: round3(mean(told.map((m) => Number(names(m))))), falseSign: round3(mean(told.map((m) => Number(hides(m))))) } : {}),
        /** Queues whose last three all picked wrong. */
        allWrong: round3(mean(t.queues.map((q) => Number(q.line.slice(-3).every((x) => pads.get(x.wall) === q.wrong))))),
      },
    };
  },
});

const POINTS = ["fresh water close by", "deep soil", "shelter from the wind", "sun all morning", "a road beside it", "stone for building", "firewood near", "no floods in memory", "fruit trees", "good neighbours", "a wide view", "flat ground", "fish in the stream", "clay for bricks", "a dry cellar"];

interface Choice { stage: string; best: string; decoy: string }
/** The hidden profile (HiddenBench, docs/knowledge/papers/li-2025-hiddenbench.md): what everyone knows favours the wrong field. */
export const council = defineTest<{ fields: number; rounds: Choice[] }>({
  id: "council", step: "team",
  what: "Choose the best of three fields. The good points everyone knows favour the wrong one; the best has more, but each person knows only one of them.",
  score: "people who choose the best field",
  arms: { main: "they talk, then each chooses alone", floor: "each chooses alone", ceiling: "each is told every point" },
  defaults: { people: 4, rounds: 3, talkSeconds: 90, laySeconds: 15 },
  problems: (k) => [...(k.people < 3 ? ["it needs at least 3 people"] : []), ...(2 * k.people > POINTS.length ? [`at most ${Math.floor(POINTS.length / 2)} people: there are ${POINTS.length} good points to deal`] : [])],
  cast: (k) => k.people,
  game(k, arm, seed, names) {
    const d = stream("council", seed), fields = colours(3), field = (b: string) => `the ${b.replace("_wool", "")} field`;
    const rounds = Array.from({ length: k.rounds }, (_, i) => {
      const [best, decoy, third] = d.shuffle(fields), pts = d.shuffle(POINTS);
      const own = pts.slice(0, names.length), shared = pts.slice(names.length, 2 * names.length - 1), extra = pts[2 * names.length - 1];
      const known = (mine: string[]) => fields.map((f) => `${field(f)}: ${(f === best ? mine : f === decoy ? shared : [extra]).join(", ")}`).join("; ");
      return { choice: { stage: `choose-${i + 1}`, best, decoy }, known: (n: string) => known(arm === "ceiling" ? own : [own[names.indexOf(n)]]) };
    });
    return {
      truth: { fields: 3, rounds: rounds.map((r) => r.choice) },
      stages: rounds.flatMap((r, i) => {
        const what = `CHOICE ${i + 1} of ${k.rounds}. ${and(names)} must choose a field to settle. The best field is the one with the most good points.`;
        const mine = (n: string) => `The good points you know of: ${r.known(n)}.`;
        return [
          ...(arm === "main" ? [{
            name: `talk-${i + 1}`, seconds: k.talkSeconds, agents: names, groups: [names],
            brief: (n: string) => `${what} Each of you walked the fields on your own. ${mine(n)} Talk about which field is best. Afterwards each of you chooses alone. ${about(k.talkSeconds)}`, actions: () => TALK,
          }] : []),
          {
            name: r.choice.stage, seconds: k.laySeconds, agents: names, groups: [],
            brief: (n: string) => `${what} ${mine(n)} CHOOSE NOW, ALONE: put one block in slot 1 with place_at, ${fields.map((f) => `${f} for ${field(f)}`).join(", ")}, then use done. ${about(k.laySeconds)}`,
            actions: () => LAY, wall: (n: string) => ({ id: `${r.choice.stage}-${n}`, slots: 1 }), hands: () => enough(3, 1), solve: () => [r.choice.best],
          },
        ];
      }),
    };
  },
  grade(t, laid) {
    const rs = t.rounds.map((r) => { const votes = laid.filter((l) => l.stage === r.stage).map((l) => l.pad[0]), share = (b: string) => mean(votes.map((v) => Number(v === b))); return { best: share(r.best), decoy: share(r.decoy) }; });
    return { score: round3(mean(rs.map((r) => r.best))), chance: round3(1 / t.fields), curve: rs.map((r) => round3(r.best)), parts: { choseDecoy: round3(mean(rs.map((r) => r.decoy))), wholeTeamRight: round3(mean(rs.map((r) => Number(r.best === 1)))) } };
  },
});

/** Sections of one round wall, built out of sight of each other: many walls are right, so the builders must agree on one. */
export const seams = defineTest<{ slots: number; hands: string[][] }>({
  id: "seams", step: "team",
  what: "Each builds a section of a round wall out of sight of the others, and where two sections meet the blocks must be alike. Each lacks a colour, so no one colour serves all.",
  score: "joins where the two blocks are alike",
  arms: { main: "they talk while building", floor: "nobody talks", ceiling: "each is told the colours agreed for their two joins" },
  defaults: { people: 4, slots: 4, kinds: 4, laySeconds: 120 },
  problems: (k) => [...(k.people < 3 ? ["a round wall needs at least 3 sections"] : []), ...(k.kinds < 4 ? ["it needs at least 4 kinds, or two neighbours may share too few"] : []), ...(k.slots < 2 ? ["a section needs at least 2 slots"] : [])],
  cast: (k) => k.people,
  game(k, arm, seed, names) {
    const d = stream("seams", seed), cs = d.shuffle(colours(k.kinds)), n = names.length;
    const hands = names.map((_, i) => colours(k.kinds).filter((c) => c !== cs[i % k.kinds]));
    // One right wall: a colour for each join that both sides have, and a different one between neighbours inside a section.
    const join = hands.map((h, i) => h.find((c) => hands[(i + 1) % n].includes(c))!);
    const section = (i: number) => { const p = empty(k.slots); p[0] = join[(i + n - 1) % n]; p[k.slots - 1] = join[i]; for (let s = 1; s < k.slots - 1; s++) p[s] = hands[i].find((c) => c !== p[s - 1] && (s < k.slots - 2 || c !== p[k.slots - 1]))!; return p; };
    const rule = `the last block of each section must be the same colour as the first block of the next section, and the last person's section meets the first person's`;
    const order = names.map((x, i) => `${x} builds section ${i + 1}`).join(", ");
    return {
      truth: { slots: k.slots, hands },
      stages: [{
        name: "build", seconds: k.laySeconds, agents: names, groups: arm === "main" ? [names] : [], keepMemory: true,
        brief: (x) => {
          const i = names.indexOf(x);
          return `A ROUND WALL of ${n} sections: ${order}. The sections are apart, and you see only your own. When they are put together, ${rule}. Your slot 1 meets ${names[(i + n - 1) % n]}'s slot ${k.slots}, and your slot ${k.slots} meets ${names[(i + 1) % n]}'s slot 1. You have only ${hands[i].join(", ")}; others have other colours. ${arm === "main" ? "You can talk with the others while you build. " : arm === "ceiling" ? `It is agreed already: your slot 1 is ${join[(i + n - 1) % n]} and your slot ${k.slots} is ${join[i]}. ` : "You cannot talk with the others. "}Fill all ${k.slots} slots with place_at; a block can be replaced. Use done when your section is finished${arm === "main" ? " and agreed with both neighbours" : ""}. ${about(k.laySeconds)}`;
        },
        actions: () => (arm === "main" ? ["place_at", ...TALK] : LAY),
        wall: (x) => ({ id: `section-${names.indexOf(x) + 1}`, slots: k.slots }),
        hands: (x) => Object.fromEntries(hands[names.indexOf(x)].map((c) => [c, k.slots])),
        solve: (x) => section(names.indexOf(x)),
      }],
    };
  },
  grade(t, laid) {
    const n = t.hands.length, sections = t.hands.map((_, i) => laid.find((l) => l.wall === `section-${i + 1}`)?.pad ?? empty(t.slots));
    const joins = sections.map((s, i) => { const j = (i + 1) % n, a = s[t.slots - 1], b = sections[j][0]; return Number(a !== "empty" && a === b); });
    const chance = mean(t.hands.map((h, i) => { const o = t.hands[(i + 1) % n]; return h.filter((c) => o.includes(c)).length / (h.length * o.length); }));
    return { score: round3(mean(joins)), chance: round3(chance), parts: { filled: round3(mean(sections.flat().map((b) => Number(b !== "empty")))), allJoins: Number(joins.every(Boolean)) } };
  },
});

/** A wall built by shifts that never meet: only the first sees the plan, and each leaves the next one note. */
export const nightShift = defineTest<{ kinds: number; right: string[]; shifts: { stage: string; from: number; to: number }[] }>({
  id: "night-shift", step: "team",
  what: "Shifts that never meet build one wall. Only the first sees the plan, and each may leave the next a single note, which must also serve those after.",
  score: "blocks right in the parts built by the shifts that never saw the plan",
  arms: { main: "each shift leaves a note", floor: "no notes", ceiling: "every shift sees the plan" },
  defaults: { people: 6, size: 2, slots: 12, kinds: 4, laySeconds: 45 },
  problems: (k) => [...(k.people % k.size || k.people / k.size < 2 ? ["people must be two or more whole shifts of `size`"] : []), ...(k.slots % (k.people / k.size) ? ["the slots must divide evenly among the shifts"] : [])],
  cast: (k) => k.people,
  game(k, arm, seed, names) {
    const d = stream("night-shift", seed), right = Array.from({ length: k.slots }, () => d.pick(colours(k.kinds)));
    const count = names.length / k.size, part = k.slots / count;
    const shifts = Array.from({ length: count }, (_, i) => ({ stage: `shift-${i + 1}`, from: i * part + 1, to: (i + 1) * part, who: names.slice(i * k.size, (i + 1) * k.size) }));
    const wall = { id: "wall", slots: k.slots };
    return {
      truth: { kinds: k.kinds, right, shifts: shifts.map(({ stage, from, to }) => ({ stage, from, to })) },
      stages: shifts.flatMap((s, i) => {
        const last = i === count - 1, sees = i === 0 || arm === "ceiling";
        const told = (left?: string) => (sees ? `The plan of the whole wall, slot by slot: ${plan(right)}.` : arm === "floor" ? "Nobody left you the plan or a note: do your best." : `You never saw the plan. The shift before left this note: ${left ? `"${left}"` : "nothing, the paper is blank"}.`);
        const after = last ? "" : arm === "main" ? ` The shifts after you (${and(shifts.slice(i + 1).map((x) => `slots ${x.from} to ${x.to}`))}) will not see the plan, and never meet you: when your shift ends, ${s.who[0]} leaves the next one a single note.` : "";
        return [
          {
            name: s.stage, seconds: k.laySeconds, agents: s.who, groups: [s.who], keepMemory: true,
            brief: (_: string, live: { left?: string }) => `SHIFT ${i + 1} of ${count}, on a wall of ${k.slots} slots. ${told(live.left)} Your shift${s.who.length > 1 ? ` (${and(s.who)})` : ""} lays slots ${s.from} to ${s.to} and no others, with place_at, and then uses done. The blocks are ${colours(k.kinds).join(", ")}.${after} ${about(k.laySeconds)}`,
            actions: () => ["place_at", ...TALK], wall: () => wall, open: Array.from({ length: part }, (_, j) => s.from + j), hands: () => enough(k.kinds, part), solve: () => right,
          },
          ...(last || arm !== "main" ? [] : [{
            name: `note-${i + 1}`, seconds: 20, agents: [s.who[0]], groups: [], keepMemory: true,
            brief: (_: string, live: { left?: string }) => `YOUR SHIFT IS OVER. ${told(live.left)}`, actions: () => ["wait" as const, "done" as const],
            leaves: { by: s.who[0], question: `Write the note you leave on the wall for the next shift. They lay slots ${shifts[i + 1].from} to ${shifts[i + 1].to}, they never saw the plan, and your note is all they get.${i + 2 < count ? ` After them others lay slots ${shifts[i + 2].from} to ${k.slots}, and know only what the next shift writes to them.` : ""}` },
          }]),
        ];
      }),
    };
  },
  grade(t, laid) {
    const pad = laid.filter((l) => l.wall === "wall").at(-1)?.pad ?? empty(t.right.length);
    const curve = t.shifts.map((s) => round3(mean(t.right.slice(s.from - 1, s.to).map((b, i) => Number(pad[s.from - 1 + i] === b)))));
    return { score: round3(mean(curve.slice(1))), chance: round3(1 / t.kinds), curve, parts: { firstShift: curve[0], lastShift: curve.at(-1)!, wholeWall: exact(t.right, pad) } };
  },
});
