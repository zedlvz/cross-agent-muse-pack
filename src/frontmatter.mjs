// Agent Skills frontmatter 解析 / 序列化 / 规范化（零依赖，仅支持 skill 用到的 YAML 子集）
const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugify(input, fallback = 'skill') {
  let s = String(input || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 64)
    .replace(/-+$/g, '');
  if (!s) s = fallback;
  return s;
}

function unquote(v) {
  const t = v.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1).replace(/\\"/g, '"').replace(/\\n/g, '\n');
  }
  return t;
}

/** 极简 YAML 子集解析：标量、一级嵌套映射（两空格缩进）、行内数组、块数组(- item) */
export function parseFrontmatter(text) {
  const src = String(text).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  if (!src.startsWith('---\n')) return { data: {}, body: src, hasFrontmatter: false };
  const end = src.indexOf('\n---', 4);
  if (end === -1) return { data: {}, body: src, hasFrontmatter: false };
  const block = src.slice(4, end);
  const rest = src.slice(end + 4).replace(/^\n/, '');
  const data = {};
  let currentKey = null;
  for (const raw of block.split('\n')) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const indent = raw.length - raw.trimStart().length;
    const line = raw.trim();
    if (indent === 0) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim();
      if (val === '') {
        data[key] = {};
        currentKey = key;
      } else if (val.startsWith('[') && val.endsWith(']')) {
        data[key] = val.slice(1, -1).split(',').map((x) => unquote(x)).filter(Boolean);
        currentKey = null;
      } else {
        data[key] = unquote(val);
        currentKey = null;
      }
    } else if (currentKey && line.startsWith('- ')) {
      if (!Array.isArray(data[currentKey])) data[currentKey] = [];
      data[currentKey].push(unquote(line.slice(2)));
    } else if (currentKey) {
      const idx = line.indexOf(':');
      if (idx !== -1) {
        if (!data[currentKey] || Array.isArray(data[currentKey])) data[currentKey] = {};
        data[currentKey][line.slice(0, idx).trim()] = unquote(line.slice(idx + 1).trim());
      }
    }
  }
  return { data, body: rest, hasFrontmatter: true };
}

function yamlScalar(v) {
  const s = String(v ?? '');
  if (s === '' || /[:#\n"']|^\s|\s$|^[-?{}\[\],&*!|>%@`]/.test(s)) {
    return JSON.stringify(s);
  }
  return s;
}

export function stringifyFrontmatter(data, body) {
  const lines = ['---'];
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'object' && !Array.isArray(v)) {
      lines.push(`${k}:`);
      for (const [k2, v2] of Object.entries(v)) {
        if (v2 === undefined || v2 === null) continue;
        lines.push(`  ${k2}: ${yamlScalar(v2)}`);
      }
    } else if (Array.isArray(v)) {
      lines.push(`${k}: ${JSON.stringify(v.map(String))}`);
    } else {
      lines.push(`${k}: ${yamlScalar(v)}`);
    }
  }
  lines.push('---');
  return lines.join('\n') + '\n' + (body ?? '');
}

const ALLOWED_TOP = new Set(['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools']);

/**
 * 按目标规范规范化 frontmatter。
 * strict=true 时把非标准顶层字段（如 version）收进 metadata，且 metadata 的值全部转字符串。
 */
export function normalizeFrontmatter(data, dirName, { strict = true } = {}) {
  const out = {};
  const notes = [];
  let name = typeof data.name === 'string' ? data.name.trim() : '';
  if (!NAME_RE.test(name) || name.length > 64) {
    const slug = slugify(name || dirName);
    notes.push(`name "${name}" 不合规，改为 "${slug}"`);
    name = slug;
  }
  if (dirName && name !== dirName) {
    const slug = slugify(dirName);
    if (NAME_RE.test(slug)) {
      if (name !== slug) notes.push(`name "${name}" 与目录 "${dirName}" 不一致，改为 "${slug}"`);
      name = slug;
    } else {
      notes.push(`目录名 "${dirName}" 不能作为合法 name，安装时以 name 为准`);
    }
  }
  out.name = name;
  let desc = typeof data.description === 'string' ? data.description.trim() : '';
  if (!desc) throw new Error(`skill "${name}" 缺少 description`);
  if (desc.length > 1024) {
    desc = desc.slice(0, 1021) + '...';
    notes.push('description 超过 1024 字符，已截断');
  }
  out.description = desc;
  if (data.license) out.license = String(data.license);
  if (data.compatibility) out.compatibility = String(data.compatibility);
  const meta = {};
  if (data.metadata && typeof data.metadata === 'object' && !Array.isArray(data.metadata)) {
    for (const [k, v] of Object.entries(data.metadata)) meta[k] = String(v);
  }
  for (const [k, v] of Object.entries(data)) {
    if (ALLOWED_TOP.has(k) || k === 'name' || k === 'description') continue;
    if (strict) {
      meta[k] = Array.isArray(v) ? v.map(String).join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v);
      notes.push(`顶层字段 ${k} 收进 metadata.${k}`);
    } else {
      out[k] = Array.isArray(v) ? v.map(String) : v;
    }
  }
  if (Array.isArray(data.allowedTools)) out['allowed-tools'] = data.allowedTools.map(String).join(' ');
  if (Object.keys(meta).length) out.metadata = meta;
  // 保持字段顺序：name, description 在前
  const ordered = { name: out.name, description: out.description };
  for (const [k, v] of Object.entries(out)) if (!(k in ordered)) ordered[k] = v;
  return { data: ordered, notes };
}

export function validateSkillMeta(data, dirName) {
  const errors = [];
  if (!data.name) errors.push('缺少 name');
  if (data.name && !NAME_RE.test(data.name)) errors.push(`name 不合规: ${data.name}`);
  if (data.name && data.name.length > 64) errors.push('name 超过 64 字符');
  if (dirName && data.name !== dirName) errors.push(`name(${data.name}) 与目录名(${dirName}) 不一致`);
  if (!data.description) errors.push('缺少 description');
  if (data.description && data.description.length > 1024) errors.push('description 超过 1024 字符');
  if (data.metadata && typeof data.metadata === 'object') {
    for (const [k, v] of Object.entries(data.metadata)) {
      if (typeof v !== 'string') errors.push(`metadata.${k} 不是字符串`);
    }
  }
  return errors;
}

export { NAME_RE };