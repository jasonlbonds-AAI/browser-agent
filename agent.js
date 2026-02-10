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
    return false;
  }

  COMMIT_MODE = true;
  COMMIT_MODE_REASON = reason || '(no reason provided)';
  console.log('⚠️  COMMIT MODE IS NOW ON for this run.');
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
  await page.addInitScript((commitMode) => {
    // Expose master toggle inside the page
    window.__COMMIT_MODE__ = !!commitMode;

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

        // If commit mode is ON, allow click guard to stand down (still auditable)
        if (window.__COMMIT_MODE__) {
          pushAudit({ type: 'commit_click_allowed', text: String(text).slice(0, 200) });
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
  }, COMMIT_MODE);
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

  console.log(`Agent running. COMMIT_MODE=${COMMIT_MODE ? 'ON' : 'OFF'}.`);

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
