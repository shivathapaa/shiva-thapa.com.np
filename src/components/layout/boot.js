// The boot script. BootScript.astro minifies it and inlines it at the top of <head>, so it runs
// before first paint; tests/unit/bootScript.test.ts holds the shipped size to 1 KB, which is why
// it reads storage as properties and leans on implicit conversions.
//
// - Restores the reader's choices (data-theme, data-dates on <html>) and keeps every switch's
//   aria-pressed in step, now and again once the switches exist (DOMContentLoaded).
// - Stores a choice when a switch is pressed: <button data-pref="theme" value="dark">.
// - Marks that JavaScript runs (data-js reveals the switches) and records Save-Data.
// - Remembers that the name plate has played this session (data-plate).
// - Names the two elements a cross-document view transition morphs: the clicked
//   a[data-morph] on the old page and the h1 on the new one (headingOutline guarantees one).
(() => {
  const doc = document;
  const root = doc.documentElement;
  // Each preference and its allowed values; the first value is the default.
  const choices = { theme: ['auto', 'light', 'dark'], dates: ['ad', 'bs'] };

  // Storage can throw (blocked cookies, some private modes); choices then last one page.
  const stored = (key, value) => {
    try {
      return value ? (localStorage[key] = value) : localStorage[key];
    } catch {}
  };

  const apply = (preference, value) => {
    const chosen = choices[preference].includes(value) ? value : choices[preference][0];
    root.dataset[preference] = chosen;
    for (const button of doc.querySelectorAll(`[data-pref=${preference}]`)) {
      // ariaPressed reflects to aria-pressed="true" or "false".
      button.ariaPressed = button.value === chosen;
    }
    return chosen;
  };

  const restore = () => {
    for (const preference in choices) apply(preference, stored(preference));
  };

  const transitionName = (element, name) => {
    element.style.viewTransitionName = name;
  };

  restore();
  root.dataset.js = '';
  if (navigator.connection?.saveData) root.dataset.saveData = '';
  try {
    if (sessionStorage.plate) root.dataset.plate = '';
  } catch {}

  // Every listener is on window: click and DOMContentLoaded bubble up to it.
  let titleLink;
  addEventListener('click', (event) => {
    const target = event.target.closest?.('[data-pref],a[data-morph]');
    const preference = target?.dataset.pref;
    if (preference) {
      stored(preference, apply(preference, target.value));
    } else {
      titleLink = target;
    }
  });

  addEventListener('DOMContentLoaded', () => {
    restore();
    try {
      if (doc.querySelector('[data-plate]')) sessionStorage.plate = 1;
    } catch {}
  });

  addEventListener('pageswap', (event) => {
    if (event.viewTransition && titleLink?.href === event.activation?.entry.url) {
      transitionName(titleLink, 'title');
    }
  });

  addEventListener('pagereveal', (event) => {
    const heading = doc.querySelector('h1');
    if (event.viewTransition && heading) {
      transitionName(heading, 'title');
      event.viewTransition.finished.then(() => transitionName(heading, ''));
    }
  });
})();
