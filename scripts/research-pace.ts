/**
 * May a research session go on? `pnpm research:pace [account ...]` asks each Claude subscription named (`login`, the one
 * Claude Code is logged into here, unless said) whether it is far enough behind its week's pace to be spent
 * (src/llm/claude-account.ts). Exit 1 when any is not, or cannot be read: a session that keeps going stops there.
 */
import { spareOf } from "../src/llm/claude-account.js";

const names = process.argv.slice(2);
const read = spareOf(names.length ? names : ["login"]);
for (const r of read) console.log(`${r.name}: ${r.no ? `stop, ${r.no}` : "go on, it has use to spare"}`);
if (read.some((r) => r.no)) process.exit(1);
