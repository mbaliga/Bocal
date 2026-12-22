/** Optional Android bridge. saveFile returns acceptance, not disk-write completion.
 * The native system picker reports completion/cancellation after the user's choice.
 * openExternal likewise returns before the intent is launched: it validates the
 * URL synchronously and returns true once that request is queued, but the actual
 * activity launch happens later on the UI thread. A launch failure there (e.g. no
 * browser available) surfaces only as a native Toast, never back to this return
 * value or a JS callback.
 * rhythmPracticeEnded passes only a finished practice session's start and end
 * (epoch ms) so the Android app can keep practice totals that an app the person
 * allows, such as Ebbflow, may read on the phone. No instrument, piece or label.
 */
export {};
declare global {
  interface Window {
    bocalHost?: {
      setTheme?(theme: "light" | "dark"): void;
      setKeepAwake?(on: boolean): void;
      saveFile?(name: string, mime: string, base64: string): boolean;
      openExternal?(url: string): boolean;
      /** Ends one practice session for the on-phone rhythm feed (only the two times cross). */
      rhythmPracticeEnded?(startMs: number, endMs: number): boolean;
    };
  }
}
