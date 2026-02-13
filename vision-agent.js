require('dotenv').config();
const Anthropic = require('@anthropic-ai/sdk');
const { chromium } = require('playwright');

const client = new Anthropic();

// --- Safety: blocked domains ---
const BLOCKED_DOMAINS = [
  "chase.com", "bankofamerica.com", "wellsfargo.com", "paypal.com", "venmo.com",
  "pornhub.com", "xvideos.com", "xnxx.com", "xhamster.com", "onlyfans.com"
];

function isDomainBlocked(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return BLOCKED_DOMAINS.some(d => host === d || host.endsWith('.' + d));
  } catch { return false; }
}

async function runVisionAgent(task) {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();
  
  console.log(`\n🎯 Task: ${task}\n`);
  
  // Navigate to start URL if provided
  const urlMatch = task.match(/https?:\/\/[^\s]+/);
  if (urlMatch) {
    const url = urlMatch[0];
    if (isDomainBlocked(url)) {
      console.log(`🚫 BLOCKED: ${url} is on denylist`);
      await browser.close();
      return;
    }
    console.log(`🌐 Navigating to: ${url}`);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2000);
  }
  
  let maxSteps = 20;
  let step = 0;
  let history = []; // Track what we've done
  
  while (step < maxSteps) {
    step++;
    console.log(`\n--- Step ${step} ---`);
    
    // Take screenshot
    const screenshot = await page.screenshot({ type: 'png' });
    const base64 = screenshot.toString('base64');
    
    // Build history summary
    const historyText = history.length > 0 
      ? `\nActions already taken:\n${history.map((h,i) => `${i+1}. ${h}`).join('\n')}\n`
      : '';
    
    // Ask Claude what to do
    const response = await client.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1024,
      messages: [{
        role: 'user',
        content: [
          {
            type: 'image',
            source: { type: 'base64', media_type: 'image/png', data: base64 }
          },
          {
            type: 'text',
            text: `Task: ${task}
${historyText}
You are controlling a browser. Look at this screenshot and decide the NEXT action.

RULES:
- If a text field is EMPTY and you need to enter text, use "type" action
- If a text field ALREADY HAS TEXT, skip typing and click search/submit
- Do NOT click on a field before typing - just use "type" directly
- Do NOT repeat actions that have already been taken
- If the task appears complete (e.g. search results are showing), use "done"

Respond with ONLY this JSON (no other text):
{"action": "type|click|scroll|done|wait|goto", "selector": "CSS selector", "value": "text or URL", "reason": "why"}

Actions:
- type: type text into a field (selector + value required)
- click: click a button or link
- scroll: scroll down
- goto: navigate to URL (put URL in value)
- wait: wait for page load
- done: task complete

Selectors:
- Search box: textarea[name='q'] or input[name='q']
- Buttons: use button text like "Google Search"
- Links: use link text`
          }
        ]
      }]
    });
    
    // Parse Claude's response
    const text = response.content[0].text;
    console.log(`🤖 Claude says: ${text}`);
    
    let instruction;
    try {
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      instruction = JSON.parse(jsonMatch[0]);
    } catch (e) {
      console.log('⚠️  Could not parse response, retrying...');
      continue;
    }
    
    // Execute action
    if (instruction.action === 'done') {
      console.log(`\n✅ Task complete: ${instruction.reason}`);
      break;
    }
    
    if (instruction.action === 'wait') {
      console.log('⏳ Waiting 2 seconds...');
      history.push(`Waited 2 seconds`);
      await page.waitForTimeout(2000);
      continue;
    }
    
    if (instruction.action === 'goto') {
      const url = instruction.value;
      if (isDomainBlocked(url)) {
        console.log(`🚫 BLOCKED: ${url} is on denylist`);
        history.push(`BLOCKED navigation to ${url}`);
        continue;
      }
      console.log(`🌐 Navigating to: ${url}`);
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      history.push(`Navigated to ${url}`);
      await page.waitForTimeout(1000);
      continue;
    }
    
    if (instruction.action === 'type') {
      console.log(`⌨️  Typing "${instruction.value}" into: ${instruction.selector}`);
      try {
        await page.fill(instruction.selector, instruction.value || '');
        history.push(`Typed "${instruction.value}" into ${instruction.selector}`);
        await page.waitForTimeout(500);
        // Press Enter after typing in search
        if (instruction.selector.includes('[name="q"]') || instruction.selector.includes('search')) {
          console.log('⏎  Pressing Enter...');
          await page.press(instruction.selector, 'Enter');
          history.push(`Pressed Enter to search`);
        }
      } catch (e) {
        console.log(`❌ Could not type: ${e.message}`);
        history.push(`FAILED to type: ${e.message}`);
      }
      await page.waitForTimeout(1000);
      continue;
    }
    
    if (instruction.action === 'click') {
      console.log(`👆 Clicking: ${instruction.selector}`);
      try {
        await page.click(instruction.selector, { timeout: 5000 });
        history.push(`Clicked ${instruction.selector}`);
      } catch (e) {
        console.log(`⚠️  CSS selector failed, trying text match...`);
        try {
          await page.getByText(instruction.selector, { exact: false }).first().click({ timeout: 5000 });
          history.push(`Clicked text "${instruction.selector}"`);
        } catch (e2) {
          console.log(`❌ Could not click: ${e2.message}`);
          history.push(`FAILED to click: ${e2.message}`);
        }
      }
      await page.waitForTimeout(500);
      continue;
    }
    
    if (instruction.action === 'scroll') {
      console.log('📜 Scrolling down...');
      await page.mouse.wheel(0, 500);
      history.push(`Scrolled down`);
      continue;
    }
    
    await page.waitForTimeout(1000);
  }
  
  console.log('\n🏁 Vision agent finished');
  console.log('Press Ctrl+C to close browser and exit');
  
  // Keep browser open for inspection
  await new Promise(() => {});
}

const task = process.argv.slice(2).join(' ');
if (!task) {
  console.log('Usage: node vision-agent.js "your task here"');
  console.log('Example: node vision-agent.js "Go to google.com and search for bulldog"');
  process.exit(1);
}

runVisionAgent(task).catch(console.error);
