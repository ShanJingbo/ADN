// From the project root, run: osascript -l JavaScript tests/macos.js
// This test uses the system WebKit with the same file: origin as the reader.
ObjC.import('WebKit');

async function checkReader() {
  const el = selector => document.querySelector(selector);
  const expect = (ok, message) => { if (!ok) throw Error(message) };
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const key = (key, modifiers = {}) => document.activeElement.dispatchEvent(
    new KeyboardEvent('keydown', {key, bubbles: true, cancelable: true, ...modifiers})
  );
  const query = el('#query');
  expect(el('#sidebar kbd').textContent.includes('⌘'), 'Mac shortcut hints missing');
  const translated = el('#translatedText');
  const entries = Object.entries(window.SLIDE_ZH);
  for (const [ref, lines] of entries) {
    expect(ref.startsWith('L') && window.COURSE.pages[ref], 'Unknown slide ' + ref);
    expect(Array.isArray(lines) && lines.length && lines.every(s => typeof s === 'string' && s.trim()), 'Bad translation ' + ref);
  }
  for (const [doc, file] of Object.entries(window.COURSE.docs)) {
    if (file.kind === 'L') expect(entries.some(([ref]) => ref.startsWith(doc + '.')), 'No translations for ' + doc);
  }

  query.focus();
  query.value = '什么是主动配电网';
  key('Enter');
  expect(el('.hit.active')?.dataset.ref === 'L1.25', 'Expected the ADN definition as the first result');
  el('#translate').click();
  await delay(150);
  expect(translated.clientHeight > 0 && el('#num').value === '25', 'Compare mode lost the selected page');
  for (const term of ['被动网络', '发电设备、负荷和储能设备', 'DSO', '并网协议', 'CIGRE']) {
    expect(translated.textContent.includes(term), 'Incomplete definition: ' + term);
  }
  key('PageDown');
  await delay(150);
  expect(translated.textContent.includes('ANM') && !translated.textContent.includes('CIGRE'), 'Stale text after PageDown');
  key('Escape');
  expect(el('#translation').hidden, 'Escape should close the translation');
  query.value = '并网协议';
  key('Enter');
  expect(!el('#translation').hidden && el('#translatedText mark')?.textContent === '并网协议', 'Translated phrase not highlighted');
  el('#exact').click();
  expect(!el('.hit[data-ref="L1.25"]') && !el('#translatedText mark'), 'Original-only search included a translated match');
  el('#exact').click();

  query.focus();
  query.value = '课件7第18页';
  key('Enter');
  await delay(200);
  expect(el('#num').value === '18' && el('#original').hash === '#page=18', 'Split View jumped past page 18');
  expect(translated.textContent.includes('二阶锥') && el('#translatedPage').textContent.includes('18'), 'Wrong chapter translation');
  el('#closeTranslation').click();
  await el('#paperStack [data-ref="L7.18"] img').decode();
  key('PageDown');
  await delay(200);
  expect(el('#num').value === '19', 'PageDown skipped a page');

  query.focus();
  query.value = '为什么要进行二阶锥松弛？';
  key('Enter', {metaKey: true});
  while (el('#ask').getAttribute('aria-busy') === 'true') await delay(100);
  expect(el('.suggest')?.textContent.includes('潮流松弛'), 'Offline model failed: ' + el('#suggestions').textContent);
  const hits = el('#hits').textContent;
  key('g', {metaKey: true});
  expect(el('#hits').textContent !== hits, 'Command-G did not move to the next match');
  // Each document filter keeps its own PDF and page. Switching between
  // assignments and lectures must not send the reader back to page one.
  el('#clear').click();
  await delay(150);
  el('.filters [data-kind="A"]').click();
  await delay(150);
  el('.groupHead[data-doc="A1"]').click();
  await delay(100);
  el('#next').click();
  await delay(150);
  expect(el('#filename').textContent.includes('第一次作业') && el('#num').value === '2', 'Assignment position was not set');
  el('.filters [data-kind="L"]').click();
  await delay(150);
  el('.groupHead[data-doc="L7"]').click();
  await delay(100);
  const pageNumber = el('#num');
  pageNumber.value = '18';
  pageNumber.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true}));
  await delay(150);
  expect(el('#filename').textContent.includes('鲁棒优化') && el('#num').value === '18', 'Lecture position was not set');
  el('.filters [data-kind="A"]').click();
  await delay(200);
  expect(el('#filename').textContent.includes('第一次作业') && el('#num').value === '2', 'Assignment position was not restored');
  el('.filters [data-kind="L"]').click();
  await delay(200);
  expect(el('#filename').textContent.includes('鲁棒优化') && el('#num').value === '18', 'Lecture position was not restored');

  return el('#stat').textContent + ' · ' + entries.length + ' 页中英对照 · 译文检索 · 分屏翻页 · 离线搜题 · ⌘ G';
}

function run() {
  const root = $.NSURL.fileURLWithPath($.NSFileManager.defaultManager.currentDirectoryPath);
  const config = $.WKWebViewConfiguration.alloc.init;
  config.websiteDataStore = $.WKWebsiteDataStore.nonPersistentDataStore;
  const source = 'addEventListener("load", () => (' + checkReader.toString() + ')().then(' +
    'message => document.title = "PASS " + message, error => document.title = "FAIL " + error));';
  const script = $.WKUserScript.alloc.initWithSourceInjectionTimeForMainFrameOnly(source, 0, true);
  config.userContentController.addUserScript(script);
  const browser = $.WKWebView.alloc.initWithFrameConfiguration($.NSMakeRect(0, 0, 640, 800), config);
  browser.loadFileURLAllowingReadAccessToURL(root.URLByAppendingPathComponent('index.html'), root);
  const deadline = Date.now() + 35000;
  while (Date.now() < deadline) {
    $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.1));
    const result = ObjC.unwrap(browser.title) || '';
    if (result.startsWith('PASS ')) return result;
    if (result.startsWith('FAIL ')) throw new Error(result);
  }
  throw new Error('WebKit timed out');
}
