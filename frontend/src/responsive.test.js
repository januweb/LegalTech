import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const styleSource = readFile(new URL("./styles.css", import.meta.url), "utf8");

test("mobile responsiveness prevents horizontal overflow on app-shell, main-area and body", async () => {
  const styles = await styleSource;

  // Body overflow protection
  assert.match(styles, /body\s*\{[^}]*overflow-x:\s*hidden/s);

  // AppShell & MainArea full width and overflow-x prevention
  assert.match(styles, /\.app-shell\s*\{[^}]*overflow-x:\s*hidden/s);
  assert.match(styles, /\.app-shell\s*\{[^}]*max-width:\s*100%/s);
  assert.match(styles, /\.main-area\s*\{[^}]*overflow-x:\s*hidden/s);
  assert.match(styles, /\.main-area\s*\{[^}]*max-width:\s*100%/s);

  // Sidebar bounds
  assert.match(styles, /\.sidebar\s*\{[^}]*max-width:\s*85vw/s);
  assert.match(styles, /\.sidebar\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(styles, /\.sidebar\s*\{[^}]*-webkit-overflow-scrolling:\s*touch/s);
});

test("mobile navigation drawer and hamburger button are configured for touch devices", async () => {
  const styles = await styleSource;

  // Hamburger button in media query
  assert.match(styles, /@media\s*\(max-width:\s*820px\)\s*\{[\s\S]*?\.mobile-hamburger-btn\s*\{[\s\S]*?display:\s*flex/s);

  // Sidebar transforms offscreen on mobile and slides in when open
  assert.match(styles, /@media\s*\(max-width:\s*820px\)\s*\{[\s\S]*?\.sidebar\s*\{[\s\S]*?transform:\s*translateX\(-100%\)/s);
  assert.match(styles, /@media\s*\(max-width:\s*820px\)\s*\{[\s\S]*?\.sidebar\.mobile-open\s*\{[\s\S]*?transform:\s*translateX\(0\)/s);

  // Frosted backdrop
  assert.match(styles, /@media\s*\(max-width:\s*820px\)\s*\{[\s\S]*?\.sidebar-backdrop\s*\{[\s\S]*?display:\s*block/s);
});

test("tables are mobile-friendly with touch scrolling and prevent layout distortion", async () => {
  const styles = await styleSource;

  // Table wrappers support touch horizontal scrolling
  assert.match(styles, /\.table-scroll,\s*\.table-wrap\s*\{[^}]*overflow-x:\s*auto/s);
  assert.match(styles, /\.table-scroll,\s*\.table-wrap\s*\{[^}]*-webkit-overflow-scrolling:\s*touch/s);
  assert.match(styles, /\.table-scroll,\s*\.table-wrap\s*\{[^}]*max-width:\s*100%/s);

  // Table column minimum width ensures readability without squashing
  assert.match(styles, /min-width:\s*580px/s);
});

test("dashboard statistics and cards stack appropriately across mobile, tablet and desktop", async () => {
  const styles = await styleSource;

  // Desktop large spacious layout (>= 1440px)
  assert.match(styles, /@media\s*\(min-width:\s*1440px\)\s*\{[\s\S]*?\.stats-grid\s*\{[\s\S]*?grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/s);

  // Standard Desktop 4 columns
  assert.match(styles, /\.stats-grid\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/s);

  // Tablet 2 columns (<= 1120px)
  assert.match(styles, /@media\s*\(max-width:\s*1120px\)\s*\{[\s\S]*?\.stats-grid\s*\{[\s\S]*?grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s);

  // Mobile stacking (<= 480px)
  assert.match(styles, /@media\s*\(max-width:\s*480px\)\s*\{[\s\S]*?\.stats-grid\s*\{[\s\S]*?grid-template-columns:\s*1fr/s);
});

test("responsive breakpoints cover 320px, 360px, 480px, 640px, 820px, 960px, 1120px and 1440px", async () => {
  const styles = await styleSource;

  // Breakpoints check
  assert.match(styles, /@media\s*\(max-width:\s*360px\)/); // 320px ultra-compact phones
  assert.match(styles, /@media\s*\(max-width:\s*480px\)/); // 375px, 390px, 430px mobile phones
  assert.match(styles, /@media\s*\(max-width:\s*640px\)/); // Large phones / phablets
  assert.match(styles, /@media\s*\(max-width:\s*820px\)/); // Tablets portrait
  assert.match(styles, /@media\s*\(max-width:\s*960px\)/); // Medium tablets
  assert.match(styles, /@media\s*\(max-width:\s*1120px\)/); // Laptops & landscape tablets
  assert.match(styles, /@media\s*\(min-width:\s*1440px\)/); // Large desktops
});

test("forms, buttons, dialogs and chat controls are optimized for touchscreens", async () => {
  const styles = await styleSource;

  // Touch targets for mobile buttons and binary choices
  assert.match(styles, /@media\s*\(max-width:\s*480px\)\s*\{[\s\S]*?\.portal-hero-actions\s*\.button\s*\{[\s\S]*?min-height:\s*44px/s);
  assert.match(styles, /@media\s*\(max-width:\s*480px\)\s*\{[\s\S]*?\.binary-choice-option\s*\{[\s\S]*?min-height:\s*44px/s);
  assert.match(styles, /@media\s*\(max-width:\s*480px\)\s*\{[\s\S]*?\.wizard-footer\s*\.button\s*\{[\s\S]*?min-height:\s*44px/s);

  // Dialogs scale cleanly on mobile
  assert.match(styles, /@media\s*\(max-width:\s*480px\)\s*\{[\s\S]*?\.modal-dialog\.payment-modal/s);

  // PiP calling widget is bounded on mobile
  assert.match(styles, /@media\s*\(max-width:\s*360px\)\s*\{[\s\S]*?\.pip-call-widget\s*\{[\s\S]*?width:\s*130px/s);
});

