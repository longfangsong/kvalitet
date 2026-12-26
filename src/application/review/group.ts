import { z } from "zod";
import { identityOf, type Finding } from "../../domain/finding.ts";
import type { RootCause } from "../../domain/report.ts";
import type { Reviewer } from "./reviewer.ts";

const Answer = z.object({ groups: z.array(z.object({ summary: z.string(), members: z.array(z.number().int()) })) });

/** Puts findings with one cause together. It only groups: no finding is dropped or reworded. */
export async function groupByRootCause(reviewer: Reviewer, findings: readonly Finding[]): Promise<RootCause[]> {
  if (findings.length < 2) return [];
  const listed = findings.map(({ rule, location, problem }, index) => `${index}. [${rule}] ${location}：${problem}`);
  const question = [
    "下面是同一个代码库中已确认的问题。",
    listed.join("\n"),
    "把出于同一个根因、做一次修改就能一起解决的问题归为一组。只是类型相同或位置相邻的不算同一根因。没有同伴的不要列出。",
    '输出：{"groups":[{"summary":"共同的根因","members":[编号]}]}',
  ].join("\n\n");
  const { groups } = await reviewer.ask(question, "grouping", Answer);

  const taken = new Set<number>();
  return groups.flatMap(({ summary, members }) => {
    const mine = [...new Set(members)].filter((index) => findings[index] !== undefined && !taken.has(index));
    if (mine.length < 2) return [];
    for (const index of mine) taken.add(index);
    return [{ summary, findings: mine.flatMap((index) => findings[index] ?? []).map(identityOf) }];
  });
}
