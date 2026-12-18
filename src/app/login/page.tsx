"use client";

import { useEffect, useState } from "react";
import { BookOpen, KeyRound, UserPlus } from "lucide-react";

const SAVED_CRED_KEY = "qjz_saved_cred_v1";

function encodeCred(u: string, p: string): string {
  const bytes = new TextEncoder().encode(JSON.stringify({ u, p }));
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function decodeCred(raw: string): { u: string; p: string } | null {
  try {
    const bin = atob(raw);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { u?: string; p?: string };
    if (typeof parsed.u === "string" && typeof parsed.p === "string") {
      return { u: parsed.u, p: parsed.p };
    }
  } catch {
    // ignore
  }
  return null;
}

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [hasAnyUser, setHasAnyUser] = useState(true);
  const [inviteRequired, setInviteRequired] = useState(false);

  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SAVED_CRED_KEY);
      if (saved) {
        const parsed = decodeCred(saved);
        if (parsed) {
          setUsername(parsed.u);
          setPassword(parsed.p);
          setRemember(true);
        }
      }
    } catch {
      // ignore
    }

    fetch("/api/auth", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (data?.authenticated) {
          window.location.href = "/";
          return;
        }
        if (data?.hasAnyUser === false) {
          setHasAnyUser(false);
          setMode("register");
        }
        setInviteRequired(Boolean(data?.inviteRequired));
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError("请输入用户名和密码");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const payload =
        mode === "register"
          ? {
              action: "register",
              username: username.trim(),
              displayName: displayName.trim() || username.trim(),
              password,
              inviteCode: inviteCode.trim() || undefined,
            }
          : {
              action: "login",
              username: username.trim(),
              password,
              remember,
            };

      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || (mode === "register" ? "注册失败" : "登录失败"));
        return;
      }
      try {
        if (remember) {
          localStorage.setItem(SAVED_CRED_KEY, encodeCred(username.trim(), password));
        } else {
          localStorage.removeItem(SAVED_CRED_KEY);
        }
      } catch {
        // ignore
      }
      window.location.href = "/";
    } catch {
      setError("网络错误，请重试");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center px-6 bg-paper text-ink">
      <div className="w-full max-w-xs space-y-6">
        <div className="space-y-2 text-center">
          <div className="w-12 h-12 rounded-xl bg-stone-panel border border-hairline flex items-center justify-center mx-auto text-ink">
            <BookOpen size={20} strokeWidth={1.75} />
          </div>
          <h1 className="text-xl font-semibold tracking-tight">轻记账</h1>
          <p className="text-xs text-ink-muted">个人专属账本 · 支持好友共享记账</p>
        </div>

        {/* Mode Switch */}
        <div className="grid grid-cols-2 bg-stone-panel p-1 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError("");
            }}
            className={`py-2 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 ${
              mode === "login"
                ? "bg-paper text-ink border border-hairline"
                : "text-ink-muted border border-transparent"
            }`}
          >
            <KeyRound size={13} strokeWidth={1.75} />
            登录
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError("");
            }}
            className={`py-2 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 ${
              mode === "register"
                ? "bg-paper text-ink border border-hairline"
                : "text-ink-muted border border-transparent"
            }`}
          >
            <UserPlus size={13} strokeWidth={1.75} />
            注册账号
          </button>
        </div>

        {!hasAnyUser && mode === "register" && (
          <div className="bg-stone-panel border border-hairline rounded-lg px-3.5 py-2.5 text-[11px] text-ink-muted leading-relaxed">
            首次启用账号系统：注册成为首位用户后，您现有的所有账单、账户与预算将自动归属到您的个人账本，零数据丢失。
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-[11px] text-ink-muted mb-1">用户名</label>
            <input
              type="text"
              name="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="用于登录（2-24位中英文或数字）"
              autoComplete="username"
              autoFocus
              className="w-full rounded-md bg-stone-panel border border-transparent focus:border-cobalt px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle outline-none"
            />
          </div>

          {mode === "register" && (
            <div>
              <label className="block text-[11px] text-ink-muted mb-1">昵称（选填）</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="共享账本中显示的名字"
                className="w-full rounded-md bg-stone-panel border border-transparent focus:border-cobalt px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] text-ink-muted mb-1">密码</label>
            <input
              type="password"
              name="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "register" ? "至少 6 位密码" : "请输入密码"}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              className="w-full rounded-md bg-stone-panel border border-transparent focus:border-cobalt px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle outline-none"
            />
          </div>

          <label className="flex items-center justify-between pt-0.5 cursor-pointer select-none">
            <span className="inline-flex items-center gap-2 text-xs text-ink-muted">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-ink"
              />
              记住密码并保持 30 天免登录
            </span>
          </label>

          {mode === "register" && inviteRequired && (
            <div>
              <label className="block text-[11px] text-ink-muted mb-1">注册邀请码</label>
              <input
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="请输入好友提供的注册邀请码"
                className="w-full rounded-md bg-stone-panel border border-transparent focus:border-cobalt px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle outline-none"
              />
            </div>
          )}

          {error && <div className="text-xs text-vermilion text-center">{error}</div>}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-md bg-ink text-paper font-medium text-sm active:opacity-85 transition-opacity disabled:opacity-50"
          >
            {loading
              ? mode === "register"
                ? "正在创建账本..."
                : "正在登录..."
              : mode === "register"
              ? "注册并进入账本"
              : "登录"}
          </button>
        </form>

        <footer className="pt-4 text-center">
          <a
            href="https://beian.miit.gov.cn/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] text-ink-subtle hover:text-ink-muted transition-colors"
          >
            粤ICP备2026210173号-1
          </a>
        </footer>
      </div>
    </div>
  );
}
