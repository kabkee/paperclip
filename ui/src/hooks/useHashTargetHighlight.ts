import { useEffect } from "react";
import { useLocation } from "@/lib/router";
import { taskChatHashAnchor } from "@/components/task-chat/scroll-navigation";

// [kabkee-local] 외부 알림(뮤뮤 알림함·푸시)에서 `#comment-<id>` / `#interaction-<id>` 로
// 들어오면 그 카드를 잠깐 강조한다. 스크롤 자체는 기존 스레드(TaskMessageScroller ·
// IssueChatThread)가 맡고, 여기서는 «어느 카드인지» 눈에 띄게만 한다.
// 대기 중 질문 카드는 타임라인 행(id)과 입력창 takeover(data-interaction-id) 두 곳에
// 동시에 그려지므로 둘 다 강조한다.

export const HASH_TARGET_CLASS = "pc-hash-target";
const HIGHLIGHT_MS = 3600;
const WAIT_MS = 12_000;
const POLL_MS = 150;

function isShown(el: HTMLElement): boolean {
  if (el.getClientRects().length === 0) return false;
  // 스레드는 측정이 끝날 때까지 opacity 로 숨겨진 채 마운트된다 — 숨은 동안 깜빡이면 아무도 못 본다.
  const check = (el as HTMLElement & { checkVisibility?: (o?: object) => boolean }).checkVisibility;
  return check ? check.call(el, { opacityProperty: true, visibilityProperty: true }) : true;
}

export function hashHighlightTargets(anchor: string, root: ParentNode = document): HTMLElement[] {
  const found = new Set<HTMLElement>();
  const byId = document.getElementById(anchor);
  if (byId && root.contains(byId)) found.add(byId);
  if (anchor.startsWith("interaction-")) {
    const id = anchor.slice("interaction-".length);
    root.querySelectorAll<HTMLElement>(`[data-interaction-id="${CSS.escape(id)}"]`).forEach(el => found.add(el));
  }
  return [...found];
}

export function useHashTargetHighlight(enabled: boolean) {
  const location = useLocation();
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    const anchor = taskChatHashAnchor(location.hash ?? "");
    if (!anchor || !(anchor.startsWith("comment-") || anchor.startsWith("interaction-"))) return;
    const lit: HTMLElement[] = [];
    let clearTimer: number | undefined;
    const started = Date.now();
    const poll = window.setInterval(() => {
      const targets = hashHighlightTargets(anchor).filter(isShown);
      if (targets.length === 0) {
        if (Date.now() - started > WAIT_MS) window.clearInterval(poll);
        return;
      }
      window.clearInterval(poll);
      for (const el of targets) {
        el.classList.remove(HASH_TARGET_CLASS);
        void el.offsetWidth; // 같은 해시를 다시 눌러도 애니메이션이 처음부터 돌게
        el.classList.add(HASH_TARGET_CLASS);
        lit.push(el);
      }
      clearTimer = window.setTimeout(() => lit.forEach(el => el.classList.remove(HASH_TARGET_CLASS)), HIGHLIGHT_MS);
    }, POLL_MS);
    return () => {
      window.clearInterval(poll);
      if (clearTimer !== undefined) window.clearTimeout(clearTimer);
      lit.forEach(el => el.classList.remove(HASH_TARGET_CLASS));
    };
  }, [enabled, location.hash, location.key]);
}
