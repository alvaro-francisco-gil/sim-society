import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Action } from "../agent/actions.js";
import {
  BeaconConfig, ContactRecord, PressRecord, Tag, TalkLedger, TruthRecord, Vec, Zone,
  gaussian, loggerText, scan, toCsv,
} from "../world/beacons.js";
import { RunLog } from "./log.js";

export interface Wearer { name: string; pos: () => Vec }

/**
 * The digital beacons of one run, whatever the world: tags on the agents and in the rooms, a scan on
 * the run's clock, the run's talk read from the log as ground truth, and the files at the end.
 * The world gives only where each wearer is and how many solid blocks lie between two points.
 */
export class BeaconRecorder {
  private talk: TalkLedger;
  private presses: PressRecord[] = [];
  private contacts: ContactRecord[] = [];
  private truth: TruthRecord[] = [];
  private people: Tag[];
  private noise: () => number;

  constructor(
    private log: RunLog, private c: BeaconConfig, seed: number, private t0: number,
    private wearers: Wearer[], private rooms: Tag[], private zones: Zone[],
    private wallsBetween: (a: Vec, b: Vec) => number,
  ) {
    this.talk = new TalkLedger(c);
    this.noise = gaussian(seed * 7919 + 17);
    this.people = wearers.map((w, i): Tag => ({ id: i + 1, name: w.name, kind: "person", pos: w.pos() }));
    log.event({ type: "world", beacons: "setup", config: c, zones, tags: [...this.people, ...rooms].map(({ id, name, kind, pos }) => ({ id, name, kind, ...(kind === "room" ? { pos } : {}) })) });
    const byName = new Map(wearers.map((w, i) => [w.name, { w, id: i + 1 }]));
    log.listen((e) => {
      if (e.type !== "action" || !e.agent) return;
      const a = e.action as Action, who = byName.get(e.agent);
      if (!who) return;
      if (a.action === "whisper") this.talk.spoke(e.t, e.agent, a.player);
      else if (a.action === "say") this.talk.spoke(e.t, e.agent, undefined, who.w.pos());
      else if (a.action === "press") this.presses.push({ t: e.t, name: e.agent, id: who.id });
    });
  }

  /** One scan at run time t (ms since the start). */
  tick(t: number): void {
    this.people.forEach((p, i) => { p.pos = this.wearers[i].pos(); });
    const posOf = (n: string) => this.people.find((p) => p.name === n)?.pos;
    const r = scan(this.c, t, [...this.people, ...this.rooms], this.wallsBetween, this.noise, this.zones, (a, b) => this.talk.talked(t, a, b, posOf));
    this.contacts.push(...r.contacts);
    this.truth.push(...r.truth);
  }

  /** Writes beacons.csv, beacons-truth.csv, beacons-presses.csv and beacons.log, at run time endT. */
  end(endT: number): void {
    const { contacts, truth, presses, people } = this, dir = this.log.dir;
    const tags = [...people, ...this.rooms];
    writeFileSync(join(dir, "beacons.csv"), toCsv(contacts.map((r) => ({ t_ms: r.t, observer: r.observer, observer_id: r.observerId, observed: r.observed, observed_id: r.observedId, observed_kind: r.kind, rssi: r.rssi })), ["t_ms", "observer", "observer_id", "observed", "observed_id", "observed_kind", "rssi"]));
    writeFileSync(join(dir, "beacons-truth.csv"), toCsv(truth.map((r) => ({ t_ms: r.t, a: r.a, b: r.b, distance: r.distance, same_zone: r.sameZone, zone_a: r.zoneA, zone_b: r.zoneB, blocks_between: r.blocksBetween, talked: r.talked })), ["t_ms", "a", "b", "distance", "same_zone", "zone_a", "zone_b", "blocks_between", "talked"]));
    writeFileSync(join(dir, "beacons-presses.csv"), toCsv(presses.map((p) => ({ t_ms: p.t, name: p.name, id: p.id })), ["t_ms", "name", "id"]));
    writeFileSync(join(dir, "beacons.log"), loggerText(new Date(this.t0), endT, tags, contacts, presses));
    this.log.event({ type: "world", beacons: "end", contacts: contacts.length, scans: truth.length && people.length > 1 ? truth.length / ((people.length * (people.length - 1)) / 2) : 0, presses: presses.length });
  }
}
