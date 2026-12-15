/* global __APP_VERSION__, __BUILD__ */
/** The game's version (package.json), shown beside every title. Bump it with each release. */
export const VERSION = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "dev";
export const VERSION_LABEL = `v${VERSION}`;
/** This build's id: page links carry it so a cached page is never reused. */
export const BUILD = typeof __BUILD__ !== "undefined" ? __BUILD__ : "dev";
