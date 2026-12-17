// node --experimental-strip-types --no-warnings scripts/check-image-alt.mjs
// Ảnh trên trang công khai (được Google lập chỉ mục) phải có ALT mô tả. ALT trống chỉ được phép khi
// dòng đó (hoặc dòng ngay trên) ghi rõ `decorative-alt` kèm lý do.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const PUBLIC_DIRS = ["app/(public)", "app/blog", "components/public"];
const PUBLIC_FILES = [
  "components/social-links.tsx", "components/product-media-gallery.tsx", "components/product-image-gallery.tsx",
  "components/product-comparison-tray.tsx", "components/public-product-card.tsx", "components/cashew-landing.tsx",
  "components/landing-site.tsx", "components/auth-split-shell.tsx", "components/brand-logo.tsx",
];
// Trang riêng tư (không lập chỉ mục): tài khoản người mua.
const PRIVATE = [/^app\/\(public\)\/buyer\/account\//];

const walk = (dir) => readdirSync(join(root, dir)).flatMap((name) => {
  const rel = `${dir}/${name}`;
  return statSync(join(root, rel)).isDirectory() ? walk(rel) : rel.endsWith(".tsx") ? [rel] : [];
});
const files = [...new Set([...PUBLIC_DIRS.flatMap(walk), ...PUBLIC_FILES])].filter((f) => !PRIVATE.some((re) => re.test(f)));

const EMPTY_ALT = /\balt=(?:""|\{\s*""\s*\}|\{[^}]*(?:\|\||\?\?)\s*""\s*\})/;
const problems = [];
let images = 0;
for (const file of files) {
  const lines = readFileSync(join(root, file), "utf8").split("\n");
  lines.forEach((line, i) => {
    if (/<(img|Image)\b/.test(line)) images++;
    if (EMPTY_ALT.test(line) && !/decorative-alt/.test(line) && !/decorative-alt/.test(lines[i - 1] ?? "")) {
      problems.push(`${file}:${i + 1}: ${line.trim().slice(0, 110)}`);
    }
  });
}
assert.deepEqual(problems, [], "Ảnh công khai thiếu ALT mô tả (thêm ALT, hoặc ghi `decorative-alt` nếu là ảnh trang trí):\n" + problems.join("\n"));

const social = readFileSync(join(root, "components/social-links.tsx"), "utf8");
assert.match(social, /alt="LinkedIn"/);
assert.match(social, /alt="Facebook"/);
assert.match(social, /linkedin\.com\/company\/vexim-global\//);
assert.match(readFileSync(join(root, "lib/config.ts"), "utf8"), /linkedin\.com\/company\/vexim-global\//, "sameAs khớp link LinkedIn");
const home = readFileSync(join(root, "app/(public)/home.tsx"), "utf8");
assert.doesNotMatch(home, /<Image src="\/brand\/vexim-v-mark-white\.png"/, "Chữ V trang trí là ảnh nền CSS, không phải thẻ ảnh");
assert.match(readFileSync(join(root, "components/product-media-gallery.tsx"), "utf8"), /alt=\{fillText\(t\.photo, \{ name, n: photoIndex \+ 1, total: images\.length \}\)\}/);

console.log(`✅ Image ALT: ${files.length} file công khai, ${images} thẻ ảnh, không có ALT trống ngoài ảnh trang trí đã ghi chú.`);
