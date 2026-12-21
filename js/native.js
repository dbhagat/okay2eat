// Native features when Okay2Eat runs inside the iOS or Android app (Capacitor).
// In a normal browser none of this is used: `native` is false and the web camera scanner runs as before.
// The app loads this same site, and Capacitor injects window.Capacitor into it, so no build step is needed.

const Cap = window.Capacitor;
export const native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
export const platform = native && Cap.getPlatform ? Cap.getPlatform() : 'web'; // 'ios' | 'android' | 'web'

function plugin(name) {
  if (!native) return null;
  if (!Cap.isPluginAvailable || !Cap.isPluginAvailable(name)) return null;
  return (Cap.Plugins && Cap.Plugins[name]) || (Cap.registerPlugin ? Cap.registerPlugin(name) : null);
}

// The phone's own barcode reader (Apple Vision on iPhone, Google ML Kit on Android), full-screen with its own viewfinder, cancel and light buttons.
// Resolves with the digits read, or null when the person cancels. Throws { denied: true } when
// camera access is off for the app, and other errors when the scanner can't start.
const ALL_FORMATS = 17; // CapacitorBarcodeScannerTypeHint.ALL; Vision treats UPC-A and EAN-13 as one anyway
const PORTRAIT = 1, BACK = 1;
export const canScanNatively = () => !!plugin('CapacitorBarcodeScanner');

export async function scanNatively() {
  const s = plugin('CapacitorBarcodeScanner');
  if (!s) throw new Error('Native scanner not available');
  try {
    const r = await s.scanBarcode({
      hint: ALL_FORMATS,
      scanInstructions: 'Point at the barcode on the pack',
      scanButton: false,
      scanText: ' ',
      cameraDirection: BACK,
      scanOrientation: PORTRAIT,
      cancelButtonAccessibilityLabel: 'Cancel',
      torchButtonOnAccessibilityLabel: 'Turn light off',
      torchButtonOffAccessibilityLabel: 'Turn light on',
      android: { scanningLibrary: 'mlkit' }, // the plugin's default on Android is ZXing, which is slower on worn labels
    });
    return (r && r.ScanResult) || null;
  } catch (e) {
    // Plugin error codes: OS-PLUG-BARC-0006 cancelled, 0007 camera access denied.
    const code = String((e && e.code) || ''), msg = String((e && e.message) || e);
    if (code.endsWith('0006') || /cancel/i.test(msg)) return null;
    if (code.endsWith('0007') || /camera access/i.test(msg)) { const err = new Error(msg); err.denied = true; throw err; }
    throw e;
  }
}

// Taptic Engine / vibration motor feedback. iPhone has no navigator.vibrate, so the web app's buzz() lands here.
// kind: 'hit' (barcode read), 'bad' (red result or a warning), 'tap' (small confirmations).
export function haptic(kind) {
  const h = plugin('Haptics');
  if (!h) return false;
  const p = kind === 'bad' ? h.notification({ type: 'ERROR' })
    : kind === 'hit' ? h.impact({ style: 'MEDIUM' })
    : h.impact({ style: 'LIGHT' });
  if (p && p.catch) p.catch(() => {});
  return true;
}

// Android's back button or back gesture. Without a listener Capacitor closes the app on the first press.
// handler() returns true when it dealt with the press (closed a sheet, went back a step); otherwise the
// app goes to the background, like pressing Home, so the next open is instant and nothing is lost.
export function onBackButton(handler) {
  const a = platform === 'android' && plugin('App');
  if (!a) return;
  a.addListener('backButton', () => { if (!handler()) a.minimizeApp().catch(() => {}); });
}
