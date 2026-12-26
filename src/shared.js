import { z } from 'zod';
import { readFileSync } from 'node:fs';
import { posix, win32 } from 'node:path';

export const expression = z.string().min(1).max(8192).describe('ExtendScript expression, e.g. app.activeDocument.pages[0], or resolve("object specifier"). Expressions execute with full scripting authority.');
export const path = z.string().min(1).max(32768).refine(value => posix.isAbsolute(value) || win32.isAbsolute(value), 'Use an absolute path.').describe('Absolute path on the computer running InDesign, not on the chat client.');
export const properties = z.record(z.string(), z.json()).describe('InDesign property names and values. Typed values: {$expr:"ColorSpace.CMYK"}, {$ref:"specifier"}, {$file:"/absolute/path"}, {$folder:"/absolute/path"}, {$undefined:true}.');
export const doc = { document: expression.default('app.activeDocument') };

const scripts = new Map();
export function script(name) {
  if (!scripts.has(name)) scripts.set(name, readFileSync(new URL(`./scripts/${name}.jsx`, import.meta.url), 'utf8'));
  return scripts.get(name);
}
