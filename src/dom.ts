/** An element of index.html by its id. Name the type when it is more than a plain element. */
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Fingers are the main way to point, as on a phone. A laptop whose screen can also be touched has a mouse, so it does not count. */
export const TOUCH = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false; // tests have no page
