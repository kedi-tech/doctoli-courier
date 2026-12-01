type BackRouter<Href> = {
  canGoBack(): boolean;
  back(): void;
  replace(href: Href): void;
};

/**
 * Goes back when there is a screen to go back to, otherwise opens `fallback`.
 *
 * After a reload (Metro, Fast Refresh, or the OS restoring the app) expo-router
 * reopens the last route with no history behind it. A bare `router.back()`
 * then does nothing but log "GO_BACK was not handled", and the user is stuck
 * on that screen.
 *
 * Typed by the router it is given, so expo-router's `Href` checks `fallback`
 * without this package depending on expo-router.
 */
export function goBackOr<Href>(router: BackRouter<Href>, fallback: Href): void {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
