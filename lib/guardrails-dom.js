async function installDomGuards(page) {
  await page.addInitScript(() => {
    // Guardrails mode:
    // - "AGENT" (default): block password field input
    // - "HUMAN": allow human typing (used during human_gate)
    const getMode = () => {
      try { return (window.__GUARDRAILS_MODE || "AGENT"); } catch { return "AGENT"; }
    };

    const isPasswordEl = (el) =>
      el && el.tagName === "INPUT" && (el.type || "").toLowerCase() === "password";

    const shouldBypass = () => getMode() === "HUMAN";

    const block = (e) => {
      if (shouldBypass()) return; // allow human typing during human gate
      const t = e.target;
      if (isPasswordEl(t)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        try { t.value = ""; } catch {}
      }
    };

    window.addEventListener("beforeinput", block, true);
    window.addEventListener("input", block, true);
    window.addEventListener(
      "keydown",
      (e) => {
        if (shouldBypass()) return; // allow human typing during human gate
        const t = e.target;
        if (isPasswordEl(t)) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      },
      true
    );

    const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    if (desc && desc.set) {
      Object.defineProperty(HTMLInputElement.prototype, "value", {
        get: desc.get,
        set(v) {
          if (shouldBypass()) return desc.set.call(this, v);
          if (isPasswordEl(this)) return;
          return desc.set.call(this, v);
        },
      });
    }
  });
}

module.exports = { installDomGuards };


