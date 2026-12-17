// Bản biên dịch thật của lib/i18n/product-page.ts (không phụ thuộc gì) cho các script kiểm tra dùng vm.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../../lib/i18n/product-page.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
vm.runInNewContext(code, { module: mod, exports: mod.exports, String, Number, RegExp, Object });
export const productPageCopyModule = mod.exports;
