// Rebuilds sample-library/sample-book/book.pdf from tools/sample-book.html.
// Only needed by developers. Run: node tools/make-sample-book.js  (needs Playwright installed)
const path = require('path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('file://' + path.join(__dirname, 'sample-book.html'));
  await page.pdf({ path: path.join(__dirname, '..', 'sample-library', 'sample-book', 'book.pdf'), format: 'A4', printBackground: true });
  await browser.close();
  console.log('Made sample-library/sample-book/book.pdf');
})();
