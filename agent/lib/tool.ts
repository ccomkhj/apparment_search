// A tool the agent can call. `confirm` marks a decision that belongs to the person: the call only
// puts a question on the dashboard, and their click carries out exactly the input they were shown.
import type { z } from "zod";

export interface Tool<S extends z.ZodType = z.ZodType> {
  description: string;
  inputSchema: S;
  confirm?: (call: { input: z.output<S> }) => string | Promise<string>;
  execute: (input: z.output<S>) => Promise<unknown>;
}
export const defineTool = <S extends z.ZodType>(tool: Tool<S>): Tool => tool as unknown as Tool;
