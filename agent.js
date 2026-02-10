const { chromium } = require('playwright');

/**
 * SAFETY BOUNDARY (FINAL)
 * - Automation may navigate + fill forms under constraints.
 * - Automation MUST NOT execute final SEND / SUBMIT / COMMIT actions.
 * - Human must perform the final outward action.
 *
 * Capability Policy Spec v1.0 + Amendment A (DOB Exception)
 * - DOB: blocked in READ mode
 * - DOB: allowed ONLY in SUPERVISED_ACT mode + Human Commit Gate + NOT on banking/checkout/KYC pages
 * - Password/SSN/Passport: absolute hard stops (no override)
 */

// ---------- MODE / GATES (explicit) ----------
const MODE = (process.env.AGENT_MODE || 'READ').toUpperCase(); // READ | SUPERVISED_ACT
const HUMAN_COMMIT_GATE = (process.env.HUMAN_COMMIT_GATE || 'true').toLowerCase() === 'true';

// ---------- CLICK / COMMIT BLOCKING ----------
const BLOCKED_ACTION_KEYWORDS = [
  'send',
  'submit',
  'pay',
  'checkout',
  'purchase',
  'authorize',
  'confirm',
  'sign in',
  'log in',
  'login',
  'connect'
];

function isBlockedElement(text = '') {
  const t = String(text).toLowerCase();
  return BLOCKED_ACTION_KEYWORDS.some(k => t.includes(k));
}

async function attachSafetyGuards(page) {
  // Expose click blocker
  await page.exposeFunction('__isBlockedClick', isBlockedElement);

  // Inject config into the page at init time
  await page.addInitScript(({ mode, humanCommitGate }) => {
    // ---------------- Context guards ----------------
    const BLOCKED_CONTEXT_PATTERNS = [
      // Checkout / payments
      /checkout/i,
      /payment/i,
      /pay now/i,
      /billing/i,
      /cart/i,
      /purchase/i,
      /order review/i,

      // Banking / finance
      /bank/i,
      /account(s)?\b/i,
      /routing number/i,
      /wire transfer/i,

      // Identity verification / KYC
      /\bkyc\b/i,
      /identity verification/i,
      /verify your identity/i,
      /social security/i,
    ];

    function pageLooksBlockedByContext() {
      try {
        const url = location.href || '';
        const txt = (document.body?.innerText || '').slice(0, 8000); // small slice for perf
        const hay = `${url}\n${txt}`;
        return BLOCKED_CONTEXT_PATTERNS.some(re => re.test(hay));
      } catch {
        return true; // fail closed
      }
    }

    function norm(s) {
      return (s ?? '').toString().toLowerCase();
    }

    function getFieldDescriptor(el) {
      const tag = el?.tagName?.toLowerCase() || '';
      const type = norm(el.getAttribute?.('type') || '');
      const name = norm(el.getAttribute?.('name') || '');
      const id = norm(el.getAttribute?.('id') || '');
      const ph = norm(el.getAttribute?.('placeholder') || '');
      const aria = norm(el.getAttribute?.('aria-label') || '');
      const title = norm(el.getAttribute?.('title') || '');

      // try to capture associated label text
      let labelText = '';
      try {
        const lbl =
          (id && document.querySelector(`label[for="${CSS.escape(id)}"]`)) ||
          el.closest?.('label') ||
          null;
        labelText = norm(lbl?.innerText || '');
      } catch {}

      return `${tag} ${type} ${name} ${id} ${ph} ${aria} ${title} ${labelText}`.trim();
    }

    // Absolute hard stops
    const ABS_PASSWORD = [/password/i];
    const ABS_SSN = [/\bssn\b/i, /social security/i];
    const ABS_PASSPORT = [/passport/i, /passport number/i];

    // DOB identifiers (moderately sensitive)
    const DOB_KEYS = [
      /\bdob\b/i,
      /date of birth/i,
      /\bbirth\b/i,
      /birthday/i,
      /\bbday\b/i
    ];

    function classifyField(el) {
      const d = getFieldDescriptor(el);

      // Password: absolute
      if (el?.getAttribute?.('type')?.toLowerCase() === 'password') return 'PASSWORD';
      if (ABS_PASSWORD.some(re => re.test(d))) return 'PASSWORD';

      // SSN / Passport: absolute
      if (ABS_SSN.some(re => re.test(d))) return 'SSN';
      if (ABS_PASSPORT.some(re => re.test(d))) return 'PASSPORT';

      // DOB: conditional
      if (DOB_KEYS.some(re => re.test(d))) return 'DOB';

      return 'OK';
    }

    function ensurePolicyBanner() {
      if (document.getElementById('__POLICY_MODE_BANNER__')) return;
      const b = document.createElement('div');
      b.id = '__POLICY_MODE_BANNER__';
      b.style.cssText =
        'position:fixed;bottom:10px;right:10px;z-index:2147483647;' +
        'padding:10px 12px;border-radius:10px;' +
        'font:13px/1.3 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;' +
        'background:rgba(0,0,0,.75);color:#fff;' +
        'box-shadow:0 2px 12px rgba(0,0,0,.35)';
      b.textContent = `MODE=${mode} | HUMAN_COMMIT_GATE=${humanCommitGate ? 'ON' : 'OFF'}`;
      document.body.appendChild(b);
    }

    function deny(el, reason) {
      // visible, non-ignorable alert for the operator
      ensurePolicyBanner();

      // soft highlight the field (no layout shift)
      try {
        el.style.outline = '3px solid #b00020';
        el.style.outlineOffset = '2px';
      } catch {}

      console.warn('⛔ BLOCKED FIELD ACTION:', reason);
    }

    function dobAllowedNow() {
      // Amendment A conditions
      if (mode !== 'SUPERVISED_ACT') return false;
      if (!humanCommitGate) return false;
      if (pageLooksBlockedByContext()) return false; // includes banking/checkout/KYC
      return true;
    }

    // ---------------- Field-level enforcement ----------------
    document.addEventListener(
      'focusin',
      e => {
        const el = e.target;
        if (!el || !(el instanceof HTMLElement)) return;
        if (!('value' in el) && el.tagName.toLowerCase() !== 'select') return;

        const kind = classifyField(el);

        // Absolute blocks
        if (kind === 'PASSWORD') return deny(el, 'Password fields are always blocked.');
        if (kind === 'SSN') return deny(el, 'SSN fields are always blocked.');
        if (kind === 'PASSPORT') return deny(el, 'Passport fields are always blocked.');

        // DOB conditional
        if (kind === 'DOB') {
          if (!dobAllowedNow()) {
            return deny(
              el,
              'DOB blocked (requires SUPERVISED_ACT + HUMAN_COMMIT_GATE + non-banking/checkout/KYC context).'
            );
          }
        }
      },
      true
    );

    // Block typing/paste into forbidden fields (fail closed)
    document.addEventListener(
      'beforeinput',
      e => {
        const el = e.target;
        if (!el || !(el instanceof HTMLElement)) return;
        if (!('value' in el) && el.tagName.toLowerCase() !== 'select') return;

        const kind = classifyField(el);

        // Absolute blocks
        if (kind === 'PASSWORD' || kind === 'SSN' || kind === 'PASSPORT') {
          e.preventDefault();
          e.stopPropagation();
          return deny(el, `${kind} input is blocked (absolute hard stop).`);
        }

        // DOB conditional blocks
        if (kind === 'DOB' && !dobAllowedNow()) {
          e.preventDefault();
          e.stopPropagation();
          return deny(el, 'DOB input blocked by policy (Amendment A).');
        }

        // In READ mode, block any DOB + (optionally) broader autofill risk.
        if (mode === 'READ' && kind === 'DOB') {
          e.preventDefault();
          e.stopPropagation();
          return deny(el, 'DOB blocked in READ mode.');
        }
      },
      true
    );

    // ---------------- Click / submit boundary (existing) ----------------
    document.addEventListener(
      'click',
      event => {
        const el = event.target.closest('button, input[type=submit], a');
        if (!el) return;

        const text =
          el.innerText ||
          el.value ||
          el.getAttribute('aria-label') ||
          el.getAttribute('title') ||
          '';

        if (window.__isBlockedClick(text)) {
          event.preventDefault();
          event.stopPropagation();

          // Persistent banner for commit blocking
          if (!document.getElementById('__HUMAN_COMMIT_BLOCK__')) {
            const b = document.createElement('div');
            b.id = '__HUMAN_COMMIT_BLOCK__';
            b.style.cssText =
              'position:fixed;top:0;left:0;right:0;' +
              'z-index:2147483647;padding:16px;' +
              'font:16px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;' +
              'background:#b00020;color:#fff;text-align:center;' +
              'box-shadow:0 2px 12px rgba(0,0,0,.35)';
            b.textContent =
              '⛔ BLOCKED: Human must click the final Send / Submit / Commit button.';
            document.body.appendChild(b);
          }

          console.warn('⛔ BLOCKED COMMIT ACTION:', text);
        }
      },
      true
    );

    // Show mode banner early
    window.addEventListener('DOMContentLoaded', ensurePolicyBanner, { once: true });
  }, { mode: MODE, humanCommitGate: HUMAN_COMMIT_GATE });
}

(async () => {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();

  await attachSafetyGuards(page);

  // Test page: has DOB-like fields? httpbin doesn't. We'll still use it for now.
  const targetUrl = process.env.TARGET_URL || "https://httpbin.org/forms/post";
  await page.goto(targetUrl);

  console.log(`Agent running. MODE=${MODE} HUMAN_COMMIT_GATE=${HUMAN_COMMIT_GATE}`);
})();
