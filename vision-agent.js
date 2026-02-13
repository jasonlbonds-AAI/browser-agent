require('dotenv').config();
const Anthropic = require('@anthropic-ai/sdk');
const { chromium } = require('playwright');

const client = new Anthropic();

// --- Safety: blocked domains ---
const BLOCKED_DOMAINS = [
  "chase.com", "bankofamerica.com", "wellsfargo.com", "paypal.com", "venmo.com",
  "pornhub.com", "xvideos.com", "xnxx.com", "xhamster.com", "onlyfans.com"
];

// --- Safety: blocked actions ---
const BLOCKED_ACTIONS = ["pay", "checkout", "purchase", "submit", "confirm", "authorize"];

function isDomainBlocked(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return BLOCKED_DOMAINS.some(d => host === d || host.endsWith('.' + d));
  } catch { return false; }
}

function isActionBlocked(action) {
  const text = (action || '').toLowerCase();
  return BLOCKED_ACTIONS.some(b => text.includes(b));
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
  
  let maxSteps = 15;
  let step = 0;
  
  while (step < maxSteps) {
    step++;
    console.log(`\n--- Step ${step} ---`);
    
    // Take screenshot
    const screenshot = await page.screenshot({ type: 'png' });
    const base64 = screenshot.toString('base64');
    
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

You are controlling a browser. Based on this screenshot, what should I do next?

IMPORTANT: For selectors, use CSS selectors or specific attributes when possible.
- For Google search: use selector "textarea[name='q']" or "input[name='q']"
- For input fields: use the input's name, id, or placeholder
- For buttons: use the button text or aria-label

Respond in this exact JSON format only (no other text):
{"action": "click|type|scroll|done|wait|goto", "selector": "CSS selector or element description", "value": "text to type if action is type, or URL if action is goto", "reason": "brief explanation"}

Actions:
- click: click an element
- type: type into a field (put CSS selector in "selector", text in "value")
- scroll: scroll down the page
- goto: navigate to a URL (put URL in "value")
- wait: wait for page to load
- done: task is complete`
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
    
    // Check for blocked actions
    if (isActionBlocked(instruction.selector) || isActionBlocked(instruction.reason)) {
      console.log(`\n🛑 BLOCKED ACTION DETECTED: "${instruction.selector}"`);
      console.log(`⚠️  This requires human approval. Continue? (y/n)`);
      
      const readline = require('readline');
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      const answer = await new Promise(resolve => rl.question('> ', resolve));
      rl.close();
      
      if (answer.toLowerCase() !== 'y') {
        console.log('❌ Action cancelled by human');
        continue;
      }
      console.log('✅ Human approved');
    }
    
    // Execute action
    if (instruction.action === 'done') {
      console.log(`\n✅ Task complete: ${instruction.reason}`);
      break;
    }
    
    if (instruction.action === 'wait') {
      console.log('⏳ Waiting 2 seconds...');
      await page.waitForTimeout(2000);
      continue;
    }
    
    if (instruction.action === 'goto') {
      const url = instruction.value;
      if (isDomainBlocked(url)) {
        console.log(`🚫 BLOCKED: ${url} is on denylist`);
        continue;
      }
      console.log(`🌐 Navigating to: ${url}`);
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(1000);
      continue;
    }
    
    if (instruction.action === 'click') {
      console.log(`👆 Clicking: ${instruction.selector}`);
      try {
        await page.click(instruction.selector, { timeout: 5000 });
      } catch (e) {
        console.log(`⚠️  CSS selector failed, trying text match...`);
        try {
          await page.getByText(instruction.selector, { exact: false }).first().click({ timeout: 5000 });
        } catch (e2) {
          console.log(`❌ Could not click: ${e2.message}`);
        }
      }
      await page.waitForTimeout(500);
    }
    
    if (instruction.action === 'type') {
      console.log(`⌨️  Typing "${instruction.value}" into: ${instruction.selector}`);
      try {
        await page.fill(instruction.selector, instruction.value || '');
        await page.waitForTimeout(500);
        // Press Enter if it looks like a search
        if (instruction.selector.includes('[name="q"]') || instruction.reason?.toLowerCase().includes('search')) {
          console.log('⏎  Pressing Enter...');
          await page.press(instruction.selector, 'Enter');
        }
      } catch (e) {
        console.log(`❌ Could not type: ${e.message}`);
      }
    }
    
    if (instruction.action === 'scroll') {
      console.log('📜 Scrolling down...');
      await page.mouse.wheel(0, 500);
    }
    
    await page.waitForTimeout(1000);
  }
  
  console.log('\n🏁 Vision agent finished');
  console.log('Press Ctrl+C to close browser and exit');
  
  await new Promise(() => {});
}

const task = process.argv.slice(2).join(' ');
if (!task) {
  console.log('Usage: node vision-agent.js "your task here"');
  console.log('Example: node vision-agent.js "Go to google.com and search for weather"');
  process.exit(1);
}

runVisionAgent(task).catch(console.error);
