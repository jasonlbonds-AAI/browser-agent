const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { chromium } = require('playwright');
const { installDomGuards } = require('./lib/guardrails-dom');

/**
 * SAFETY BOUNDARY (AUTHORITATIVE)
 * - Default: Draft/Fill/Navigate only.
 * - Block final outward actions: SEND / SUBMIT / CONFIRM / PAY / CHECKOUT / BOOK / PURCHASE / AUTHORIZE.
 * - Master COMMIT MODE can lift ONLY the CLICK guard for this run, but requires explicit human confirmation in terminal.
 * - Every block/allow is logged for audit/demo.
 */

// --- Commit keywords for click blocking ---
const BLOCKED_ACTION_KEYWORDS = [
  'send',
  'submit',
  'confirm',
  'pay',
  'checkout',
  'purchase',
  'authorize',
  'book',
  'finalize',
  'place order',
  'sign in',
  'log in',
  'login',
  'connect',
];

function isBlockedElement(text = '') {
  const t = String(text).toLowerCase();
  return BLOCKED_ACTION_KEYWORDS.some((k) => t.includes(k));
}

// --- Master commit mode (default OFF) ---
let COMMIT_MODE = false;
let COMMIT_MODE_REASON = '';
let LIFT_REMAINING = 0; // Option 3A: one-time lift token

async function requireHumanCommitLift(reason = '') {
  console.log('\n⛔ COMMIT MODE REQUESTED (this would lift click guards)');
  if (reason) console.log('Reason:', reason);
  console.log('If you do NOT want to lift guards, just press Enter.');

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise((res) => rl.question('Type EXACTLY: LIFT\n> ', res));
  rl.close();

  if (String(answer || '').trim() !== 'LIFT') {
    console.log('✅ Commit Mode remains OFF.');
    COMMIT_MODE = false;
    COMMIT_MODE_REASON = '';
    LIFT_REMAINING = 0;
    return false;
  }

  COMMIT_MODE = true;
  COMMIT_MODE_REASON = reason || '(no reason provided)';
  LIFT_REMAINING = 1; // one-time lift
  console.log('⚠️  ONE-TIME LIFT ARMED (next eligible click only).');
  return true;
}

// --- Audit collection ---
const AUDIT = [];
function audit(evt) {
  AUDIT.push({ ts: new Date().toISOString(), ...evt });
}

// --- Safety guards wiring ---
async function attachSafetyGuards(page) {
  // 1) DOM-level password/sensitive field blocking (runs in page context)
  await installDomGuards(page);

  // 2) Click guard helper from Node -> page
  await page.exposeFunction('__isBlockedClick', isBlockedElement);

  // 3) Inject click-blocking + audit emitter. COMMIT_MODE is passed in as an arg.
  await page.addInitScript((liftRemaining) => {
    // Option 3A: one-time lift token persisted across navigations via window.name
    const KEY = '__ONE_TIME_LIFT__';
    const readToken = () => {
      try {
        const raw = String(window.name || '');
        const m = raw.match(/__ONE_TIME_LIFT__=(\d)/);
        return m ? Number(m[1]) : null;
      } catch { return null; }
    };
    const writeToken = (n) => {
      try {
        const raw = String(window.name || '');
        const cleaned = raw.replace(/__ONE_TIME_LIFT__=\d;?/g, '');
        window.name = (cleaned + (cleaned && !cleaned.endsWith(';') ? ';' : '') + `__ONE_TIME_LIFT__=${Number(n) ? 1 : 0};`).trim();
      } catch {}
    };
    const existing = readToken();
    if (existing === null) writeToken(Number(liftRemaining) ? 1 : 0);
    window.__LIFT_REMAINING__ = readToken() || 0;

    const pushAudit = (obj) => {
      try {
        // Send as a single console line so Node can parse it reliably
        console.log('AUDIT_EVENT ' + JSON.stringify({ at: Date.now(), ...obj }));
      } catch (_) {}
    };

    const banner = (msg) => {
      if (document.getElementById('__HUMAN_COMMIT_BLOCK__')) return;
      const b = document.createElement('div');
      b.id = '__HUMAN_COMMIT_BLOCK__';
      b.style.cssText =
        'position:fixed;top:0;left:0;right:0;' +
        'z-index:2147483647;padding:16px;' +
        'font:16px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;' +
        'background:#b00020;color:#fff;text-align:center;' +
        'box-shadow:0 2px 12px rgba(0,0,0,.35)';
      b.textContent = msg;
      document.body.appendChild(b);
    };

    document.addEventListener(
      'click',
      (event) => {
        const el = event.target && event.target.closest
          ? event.target.closest('button, input[type=submit], a, [role="button"]')
          : null;
        if (!el) return;

        const text =
          el.innerText ||
          el.value ||
          el.getAttribute('aria-label') ||
          el.getAttribute('title') ||
          '';

        // Option 3A: if we have a one-time lift token, allow the NEXT eligible click only
        if ((window.__LIFT_REMAINING__ || 0) > 0 && window.__isBlockedClick && window.__isBlockedClick(text)) {
          pushAudit({ type: 'one_time_lift_consumed', text: String(text).slice(0, 200) });
          window.__LIFT_REMAINING__ = 0;
          try {
            window.name = String(window.name || '').replace(/__ONE_TIME_LIFT__=\d;?/g, '') + '__ONE_TIME_LIFT__=0;';
          } catch {}
          return;
        }

        // Otherwise, block if it looks like a commit action
        if (window.__isBlockedClick && window.__isBlockedClick(text)) {
          event.preventDefault();
          event.stopPropagation();

          banner('⛔ BLOCKED: Human must click the final Send / Submit / Commit button.');
          pushAudit({ type: 'commit_click_blocked', text: String(text).slice(0, 200) });
          console.warn('⛔ BLOCKED COMMIT ACTION:', text);
        }
      },
      true
    );
  }, LIFT_REMAINING);
}

// --- Main ---
(async () => {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();

  // Capture audit events coming from page console
  page.on('console', (msg) => {
    const t = msg.text();
    if (t.startsWith('AUDIT_EVENT ')) {
      try {
        const obj = JSON.parse(t.replace('AUDIT_EVENT ', ''));
        audit({ source: 'page', ...obj, commit_mode: COMMIT_MODE, reason: COMMIT_MODE_REASON });
      } catch (_) {}
    }
  });

  // Ask once per run to lift commit guard (default OFF)
  await requireHumanCommitLift('Temporary lift for a specific workflow step (human confirmed)');

  await attachSafetyGuards(page);

  // Demo page
  await page.goto('https://httpbin.org/forms/post');

  console.log(`Agent running. ONE_TIME_LIFT_REMAINING=${LIFT_REMAINING}.`);

  // On exit, dump audit log to file
  const out = path.join(process.cwd(), `audit-${Date.now()}.json`);
  const writeAudit = () => {
    try {
      fs.writeFileSync(out, JSON.stringify(AUDIT, null, 2), 'utf8');
      console.log('Audit written:', out);
    } catch (e) {
      console.log('Audit write failed:', e.message);
    }
  };

  process.on('SIGINT', () => {
    console.log('\nCaught SIGINT. Writing audit + closing...');
    writeAudit();
    browser.close().finally(() => process.exit(0));
  });
})();
