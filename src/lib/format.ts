export function stars(n: number): string {
  if (n >= 10000) {
    const v = n / 10000;
    return (v >= 100 ? Math.round(v) : v.toFixed(1)).toString().replace(/\.0$/, "") + "万";
  }
  if (n >= 1000) {
    const v = n / 1000;
    return (v >= 100 ? Math.round(v) : v.toFixed(1)).toString().replace(/\.0$/, "") + "k";
  }
  return String(n);
}

export function ago(iso: string): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const d = Math.max(0, (Date.now() - t) / 1000);
  if (d < 3600) return `${Math.floor(d / 60)} 分钟前`;
  if (d < 86400) return `${Math.floor(d / 3600)} 小时前`;
  if (d < 86400 * 30) return `${Math.floor(d / 86400)} 天前`;
  if (d < 86400 * 365) return `${Math.floor(d / 604800)} 周前`;
  return `${(d / 31536000).toFixed(1)} 年前`;
}

export const PERIOD: Record<string, string> = {
  today: "日",
  "this week": "周",
  "this month": "月",
};

export function ownerName(full: string): [string, string] {
  const i = full.indexOf("/");
  if (i < 0) return ["", full];
  return [full.slice(0, i), full.slice(i + 1)];
}
