import { parentPort, workerData } from "node:worker_threads";
import { quickCheck } from "./quick.ts";
try { parentPort!.postMessage({ result: await quickCheck(workerData.dir, workerData.options) }); }
catch (e) { parentPort!.postMessage({ error: (e as Error).message }); }
