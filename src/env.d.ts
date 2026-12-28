/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SERVER_URL?: string;
}

interface Window {
  /** Older versions of Safari. */
  webkitAudioContext?: typeof AudioContext;
  /** The running game, to look around in from the console during development. */
  __game?: import('./main.ts').Game;
}
