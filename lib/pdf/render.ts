import "server-only";

/**
 * In một trang "bản in" của chính website ra PDF khổ A4 bằng Chromium chạy trên máy chủ
 * (chủ dự án duyệt 02/12/2026). Trên Vercel dùng bản Chromium rút gọn @sparticuz/chromium;
 * máy phát triển dùng Chromium cài sẵn (PDF_CHROMIUM_PATH hoặc đường dẫn Playwright).
 *
 * Trang bản in (app/print/...) tự lo bố cục, lề và ngắt trang bằng CSS; ở đây chỉ thêm chân
 * trang (tên tài liệu, ngày tạo, số trang) mà CSS không làm được.
 */
const LOCAL_CHROMIUM = "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome";

async function launch() {
  const puppeteer = (await import("puppeteer-core")).default;
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    const chromium = (await import("@sparticuz/chromium")).default;
    return puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: true });
  }
  return puppeteer.launch({ executablePath: process.env.PDF_CHROMIUM_PATH || LOCAL_CHROMIUM, headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"] });
}

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function renderPdf(url: string, footerLabel: string): Promise<Uint8Array> {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: "networkidle0", timeout: 45_000 });
    await page.evaluate(() => document.fonts.ready);
    const pdf = await page.pdf({
      format: "A4", printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate: `<div style="width:100%;font-family:Arial,sans-serif;font-size:6.5pt;color:#7C899E;padding:0 15mm;display:flex;justify-content:space-between"><span>${escapeHtml(footerLabel)} · Generated <span class="date"></span></span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
    });
    return new Uint8Array(pdf);
  } finally {
    await browser.close().catch(() => {});
  }
}
