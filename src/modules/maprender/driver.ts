// What the map render test (src/modules/maprender.test.ts) asks of a browser: open a page, run an expression in it, and
// take a picture of what it shows. Headless Chrome (chrome.ts) and Safari (safari.ts) each do it their own way.

export interface PageDriver {
  /** The browser's name, for the test's messages. */
  readonly name: string;
  /** Opens url in the page, replacing what it showed. */
  open(url: string): Promise<void>;
  /** The value of a JavaScript expression in the page; a promise is waited for. */
  evaluate<T>(expression: string): Promise<T>;
  /** A PNG of the page's viewport, as a data URL. */
  screenshot(): Promise<string>;
  /** Closes the browser. */
  close(): Promise<void>;
}
