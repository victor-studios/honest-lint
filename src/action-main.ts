// Entry point for the bundled GitHub Action (dist/action.mjs).
import { runAction } from "./action.js";

runAction({ env: process.env, out: (text) => console.log(text) }).then((code) => {
  process.exitCode = code;
});
