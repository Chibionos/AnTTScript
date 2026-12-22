// Asks Z3 one question at a time. Z3 is trusted, like the translation.
import { init, Z3_lbool } from "z3-solver";

export type Answer = "unsat" | "sat" | "unknown";
export interface Solver { ask(text: string): Promise<Answer>; stop(): void }
let ready: Promise<Solver> | null = null;

export function solver(): Promise<Solver> {
  return (ready ??= (async (): Promise<Solver> => {
    const { Z3, em } = await init();
    // Four seconds for each question. After that the answer is "unknown", which proves nothing.
    Z3.global_param_set("timeout", "4000");
    const context = Z3.mk_context(Z3.mk_config());
    let turn = Promise.resolve<unknown>(null);
    return {
      ask(text) {
        const mine = turn.then(async (): Promise<Answer> => {
          const s = Z3.mk_solver(context);
          Z3.solver_inc_ref(context, s);
          try {
            // Read the text before the check starts. Z3's own "evaluate this text" call
            // works in another thread, and the text can be overwritten while it reads.
            Z3.solver_from_string(context, s, text);
            const wrong = Z3.get_error_code(context);
            if (wrong) throw new Error(`Z3 couldn't read the question: ${Z3.get_error_msg(context, wrong)}`);
            const a = await Z3.solver_check(context, s);
            return a === Z3_lbool.Z3_L_FALSE ? "unsat" : a === Z3_lbool.Z3_L_TRUE ? "sat" : "unknown";
          } finally { Z3.solver_dec_ref(context, s); }
        });
        turn = mine.catch(() => null);
        return mine;
      },
      // The next question starts a new Z3, because this one can't answer any more.
      stop() { ready = null; (em as { PThread?: { terminateAllThreads(): void } }).PThread?.terminateAllThreads(); },
    };
  })());
}
