import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { DEFAULT_EXCLUDE } from "./config.js";
import { globToRegExp } from "./text.js";
import type { ResolvedConfig } from "./types.js";

const posix = (path: string): string => path.split(sep).join("/");

/**
 * Turns the paths from the command line into the list of files to lint, relative to `cwd`.
 * A folder is walked and filtered by `include` and `exclude`; a file named directly is always linted.
 */
export function findFiles(paths: readonly string[], config: ResolvedConfig, cwd = process.cwd()): string[] {
  const include = config.include.map(globToRegExp);
  // The built-in skips (dot folders, node_modules, README.md...) apply inside the folder you name, never to the
  // path leading up to it: "../site/content" and ".content" are fine to lint. Your own globs see both paths.
  const builtin = config.exclude.filter((glob) => DEFAULT_EXCLUDE.includes(glob)).map(globToRegExp);
  const exclude = config.exclude.filter((glob) => !DEFAULT_EXCLUDE.includes(glob)).map(globToRegExp);
  const matches = (list: RegExp[], path: string) => list.some((pattern) => pattern.test(path) || pattern.test(`/${path}`.slice(1)));
  const found = new Set<string>();
  for (const given of paths.length > 0 ? paths : ["."]) {
    const absolute = resolve(cwd, given);
    if (!existsSync(absolute)) throw new Error(`No such file or folder: ${given}`);
    if (statSync(absolute).isFile()) {
      found.add(posix(relative(cwd, absolute)) || given);
      continue;
    }
    for (const entry of readdirSync(absolute, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const full = join(entry.parentPath, entry.name);
      // Globs are matched against the path from the working folder and from the folder given.
      const fromCwd = posix(relative(cwd, full));
      const fromGiven = posix(relative(absolute, full));
      const included = matches(include, fromCwd) || matches(include, fromGiven);
      const excluded =
        matches(exclude, fromCwd) ||
        matches(exclude, fromGiven) ||
        matches(exclude, `x/${fromGiven}`) ||
        matches(builtin, `x/${fromGiven}`);
      if (included && !excluded) found.add(fromCwd);
    }
  }
  return [...found].sort();
}
