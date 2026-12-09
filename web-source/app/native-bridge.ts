/** Optional Android bridge. saveFile returns acceptance, not disk-write completion.
 * The native system picker reports completion/cancellation after the user's choice.
 * openExternal likewise returns before the intent is launched: it validates the
 * URL synchronously and returns true once that request is queued, but the actual
 * activity launch happens later on the UI thread. A launch failure there (e.g. no
 * browser available) surfaces only as a native Toast, never back to this return
 * value or a JS callback.
 */
export {};
declare global {
  interface Window {
    bocalHost?: {
      setTheme?(theme: "light" | "dark"): void;
      setKeepAwake?(on: boolean): void;
      saveFile?(name: string, mime: string, base64: string): boolean;
      openExternal?(url: string): boolean;
    };
    /**
     * Called by the Android shell when the system Back button is pressed.
     * Returns true when the page handled it (closed a dialog, or went back to
     * Tune from another workspace); false means the shell may close the app.
     */
    bocalBack?(): boolean;
  }
}
