// Firefox preferences for the kiosk profile (copied fresh on every start by
// zuil-kiosk-browser.sh). Profile-only: the desktop's own Firefox is untouched.

// No first-run, welcome, update or default-browser pages.
user_pref("browser.aboutwelcome.enabled", false);
user_pref("trailhead.firstrun.didSeeAboutWelcome", true);
user_pref("browser.startup.homepage_override.mstone", "ignore");
user_pref("startup.homepage_welcome_url", "");
user_pref("startup.homepage_welcome_url.additional", "");
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("datareporting.policy.dataSubmissionEnabled", false);
user_pref("datareporting.healthreport.uploadEnabled", false);
user_pref("toolkit.telemetry.reportingpolicy.firstRun", false);
user_pref("app.update.auto", false);
user_pref("browser.newtabpage.enabled", false);
user_pref("extensions.pocket.enabled", false);
user_pref("browser.translations.enable", false);
user_pref("browser.translations.automaticallyPopup", false);

// Nothing remembered: no passwords (the PIN), no form history, no crash restore.
user_pref("signon.rememberSignons", false);
user_pref("browser.formfill.enable", false);
user_pref("browser.sessionstore.resume_from_crash", false);
user_pref("browser.sessionstore.max_resumed_crashes", 0);
user_pref("toolkit.startup.max_resumed_crashes", -1);

// No way out from the keyboard or by touch.
user_pref("browser.quitShortcut.disabled", true);
user_pref("browser.tabs.warnOnClose", false);
user_pref("devtools.policy.disabled", true);
user_pref("ui.key.menuAccessKeyFocuses", false);
user_pref("browser.link.open_newwindow", 1);
user_pref("browser.link.open_newwindow.restriction", 0);
user_pref("browser.gesture.swipe.left", "");
user_pref("browser.gesture.swipe.right", "");
user_pref("browser.gesture.pinch.in", "");
user_pref("browser.gesture.pinch.out", "");
user_pref("apz.allow_zooming", false);
user_pref("apz.overscroll.enabled", false);
user_pref("widget.disable-swipe-tracker", true);
user_pref("dom.w3c.touch_events.enabled", 1);
user_pref("browser.download.useDownloadDir", true);
user_pref("print.enabled", false);

// No desktop portals: in the kiosk session nothing answers them, and every
// lookup waited for a 25 s D-Bus timeout before the page appeared.
user_pref("widget.use-xdg-desktop-portal.settings", 0);
user_pref("widget.use-xdg-desktop-portal.file-picker", 0);
user_pref("widget.use-xdg-desktop-portal.mime-handler", 0);
user_pref("widget.use-xdg-desktop-portal.open-uri", 0);
user_pref("widget.use-xdg-desktop-portal.location", 0);
user_pref("widget.use-xdg-desktop-portal.native-messaging", 0);
