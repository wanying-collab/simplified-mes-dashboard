const crypto = require('node:crypto');
const { functionText } = require('./production-classification.cjs');
const REVISION = 'merged-analysis-navigation-v1';

// This overlay changes navigation only; all analysis and export functions stay intact.
function promote(root, previous) {
  const files = new Map(previous);
  let source = files.get('assets/simple-mes.js').toString();
  const replace = (before, after) => {
    if (source.split(before).length !== 2) throw Error('Navigation anchor changed: ' + before.slice(0, 100));
    source = source.replace(before, () => after);
  };
  replace('  let pureProcessingCache = null;', '  let sectionNavigationState = null;\n  let pureProcessingCache = null;');
  replace('  renderAll();\n  setupSectionNavigation();', '  renderAll();');
  replace('    renderPureProcessing(view);', '    renderPureProcessing(view);\n    setupSectionNavigation();');

  const directory = functionText(source, 'buildAnalysisDirectory');
  replace(directory, directory.replace(
    '.filter((heading) => cleanString(heading.textContent));',
    '.filter((heading) => cleanString(heading.textContent) && !heading.closest("[data-pure-analysis-view]"));'
  ).replace(
    '        targetId = `analysis-heading-${index + 1}`;\n        heading.id = targetId;',
    '        const baseId = `analysis-heading-${index + 1}`;\n        targetId = baseId;\n        let suffix = 1;\n        while (usedIds.has(targetId) || (document.getElementById(targetId) && document.getElementById(targetId) !== heading)) {\n          targetId = `${baseId}-${suffix++}`;\n        }\n        heading.id = targetId;'
  ));

  replace(functionText(source, 'setupSectionNavigation'), `  function setupSectionNavigation() {
    if (!sectionNavigationState) {
      const navigation = { sections: [], observer: null };
      sectionNavigationState = navigation;
      navigation.setActive = (targetId) => {
        navigation.sections.forEach(({ link }) => {
          const active = link.getAttribute("data-nav-target") === targetId;
          link.classList.toggle("is-active", active);
          if (active) link.setAttribute("aria-current", "location");
          else link.removeAttribute("aria-current");
        });
      };
      navigation.onScroll = () => {
        let currentId = navigation.sections[0]?.section.id;
        navigation.sections.forEach(({ section }) => {
          if (section.getBoundingClientRect().top <= 180) currentId = section.id;
        });
        navigation.setActive(currentId);
      };
      if ("IntersectionObserver" in window) {
        navigation.observer = new IntersectionObserver((entries) => {
          const visible = entries.filter((entry) => entry.isIntersecting && entry.target.isConnected)
            .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
          if (visible) navigation.setActive(visible.target.id);
        }, { rootMargin: "-20% 0px -55% 0px", threshold: [0.1, 0.25, 0.4, 0.6] });
      } else {
        window.addEventListener("scroll", navigation.onScroll, { passive: true });
      }
    }
    const navigation = sectionNavigationState;
    // Reuse one observer; discard references to headings replaced by renderAll.
    navigation.observer?.disconnect();
    navigation.sections = buildAnalysisDirectory().filter((item) => item.link && item.section);
    navigation.sections.forEach(({ section }) => navigation.observer?.observe(section));
    navigation.onScroll();
  }
`);

  replace('          const details = targetSection.closest("details");\n          if (details) {\n            details.open = true;\n          }',
    '          let ancestor = targetSection;\n          while (ancestor) {\n            if (ancestor.tagName === "DETAILS") ancestor.open = true;\n            ancestor = ancestor.parentElement;\n          }');

  for (const title of ['純加工排程參考', '原始加工與純加工占比比較', '相同品名純加工平均比較', '各機台純加工流程明細']) {
    replace(title + '（新增）', title);
  }
  files.set('assets/simple-mes.js', Buffer.from(source));
  const version = crypto.createHash('sha256').update(source).digest('hex').slice(0, 12);
  for (const entry of ['portal-x7k9m4q2/index.html', 'portal-X7K9M4Q2.html']) {
    const html = files.get(entry).toString();
    if ((html.match(/assets\/simple-mes\.js\?v=[a-f0-9]{12}/g) || []).length !== 1) throw Error('Navigation entry changed: ' + entry);
    files.set(entry, Buffer.from(html.replace(/assets\/simple-mes\.js\?v=[a-f0-9]{12}/, 'assets/simple-mes.js?v=' + version)));
  }
  return files;
}
module.exports = { REVISION, promote };
