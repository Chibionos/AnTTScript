#!/usr/bin/env node
import { ci } from "../src/ci.ts";
process.exitCode = await ci(process.argv.slice(2));
