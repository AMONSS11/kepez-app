// The few things that only exist inside the Android app. On the web they do nothing,
// and the code for them is only downloaded inside the app.

type Bridge = { isNativePlatform?: () => boolean };

const insideApp = () => Boolean((window as { Capacitor?: Bridge }).Capacitor?.isNativePlatform?.());

/** Android's Back button goes back a page, and closes the app only from the first one. */
export function listenForBackButton(goBack: () => void): () => void {
  if (!insideApp()) return () => {};
  let stopped = false;
  let remove = () => {};
  void import("@capacitor/app").then(async ({ App }) => {
    const listener = await App.addListener("backButton", ({ canGoBack }) => {
      if (canGoBack) goBack();
      else void App.exitApp();
    });
    if (stopped) void listener.remove();
    else remove = () => void listener.remove();
  });
  return () => {
    stopped = true;
    remove();
  };
}

/** White clock and battery icons over the blue header, dark ones over the white menu, in light and dark mode alike. */
export function styleSystemBars() {
  if (!insideApp()) return;
  void import("@capacitor/core").then(async ({ SystemBars, SystemBarsStyle, SystemBarType }) => {
    await SystemBars.setStyle({ style: SystemBarsStyle.Dark, bar: SystemBarType.StatusBar });
    await SystemBars.setStyle({ style: SystemBarsStyle.Light, bar: SystemBarType.NavigationBar });
  });
}
