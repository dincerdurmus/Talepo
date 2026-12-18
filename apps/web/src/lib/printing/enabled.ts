/** The guided composer is the default. An explicit opt-out restores the
 * previous flow for both the browser and newly submitted print jobs. */
export function guidedComposerEnabled() {
  const flag = process.env.NEXT_PUBLIC_PRINTING_PILOT;
  return flag === undefined || flag === "1";
}
