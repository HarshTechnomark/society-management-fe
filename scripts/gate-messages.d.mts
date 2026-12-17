/** Types of `gate-messages.mjs` (the guard console's message bundle, spec 27 BR-27-64). */
export declare const LOCALES: string[];
export declare function fullMessages(locale: string): Record<string, string>;
export declare function gateModules(): string[];
export declare function keysNamed(
  code: string,
  allKeys: Set<string>,
): { exact: Set<string>; prefixes: Set<string> };
export declare function gateKeys(files?: string[]): string[];
export declare function gateMessages(locale: string, keys?: string[]): Record<string, string>;
export declare const GATE_TEXT_DIR: string;
export declare function gateFile(locale: string): string;
export declare function serialise(obj: unknown): string;
