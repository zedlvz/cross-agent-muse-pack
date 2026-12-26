// 外搜前的密钥/隐私脱敏（纯函数，可单独测试）
const RULES = [
  { name: 'openai-key', re: /\bsk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{16,}\b/g },
  { name: 'anthropic-key', re: /\bsk-ant-[A-Za-z0-9_-]{16,}\b/g },
  { name: 'github-token', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { name: 'github-pat', re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
  { name: 'aws-key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { name: 'google-key', re: /\bAIza[0-9A-Za-z_-]{30,}\b/g },
  { name: 'slack-token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { name: 'jwt', re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  { name: 'bearer', re: /\bBearer\s+[A-Za-z0-9._~+/=-]{10,}/gi },
  { name: 'cookie', re: /\b(?:Cookie|Set-Cookie)\s*:\s*[^\r\n]+/gi },
  { name: 'password-kv', re: /\b(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token|refresh[_-]?token)\s*[:=]\s*["']?[^\s"',;]{4,}/gi },
  { name: 'email', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { name: 'win-user-path', re: /\b[A-Za-z]:\\Users\\[^\\\s"'<>]+/g },
  { name: 'unix-home-path', re: /\/(?:home|Users)\/[^/\s"'<>]+/g },
  { name: 'private-ip', re: /\b(?:10\.(?:\d{1,3}\.){2}\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|127\.0\.0\.1)(?::\d+)?\b/g },
  { name: 'url-credentials', re: /(https?:\/\/)[^/\s:@]+:[^/\s@]+@/g },
];

export function redact(input) {
  const raw = String(input ?? '');
  const hits = [];
  for (const { name, re } of RULES) {
    re.lastIndex = 0;
    if (re.test(raw)) hits.push(name);
  }
  let text = raw;
  for (const { name, re } of RULES) {
    re.lastIndex = 0;
    text = text.replace(re, (m) => (name === 'url-credentials' ? `${m.split('//')[0]}//***:***@` : `[已脱敏:${name}]`));
  }
  return { text, hits: [...new Set(hits)] };
}

export function assertRedacted(text) {
  const r = redact(text);
  if (r.hits.length) throw new Error(`仍含敏感信息: ${r.hits.join(', ')}`);
  return true;
}

if (process.argv[1] && process.argv[1].endsWith('redact.mjs')) {
  const fs = await import('node:fs');
  const file = process.argv[2];
  const raw = file ? fs.readFileSync(file, 'utf8') : fs.readFileSync(0, 'utf8');
  const r = redact(raw);
  process.stdout.write(r.text);
  if (r.hits.length) process.stderr.write(`\n[已脱敏类型] ${r.hits.join(', ')}\n`);
}