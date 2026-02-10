async function installDomGuards(page) {
  await page.addInitScript(() => {
    const isPasswordEl = (el) =>
      el && el.tagName === "INPUT" && (el.type || "").toLowerCase() === "password";

    const block = (e) => {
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
          if (isPasswordEl(this)) return;
          return desc.set.call(this, v);
        },
      });
    }
  });
}

module.exports = { installDomGuards };
