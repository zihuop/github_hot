import { ApiError } from "./api";

export function errorText(e: Error): { title: string; message: string; hint: string } {
  if (e instanceof ApiError) {
    if (e.kind === "limit") return { title: "触发 GitHub 限流", message: e.message, hint: e.hint };
    if (e.kind === "token") return { title: "Token 无法使用", message: e.message, hint: e.hint };
    return { title: "请求失败", message: e.message, hint: e.hint };
  }
  return {
    title: "请求失败",
    message: e.message || "未知错误",
    hint: "检查网络后重试；若在 Alfred/代理环境，确认 api.github.com 可直连。",
  };
}
