"use client";

import { useEffect, useMemo, useState } from "react";
import { timeline, type TimelineMessage } from "@/lib/pipeline/timeline";
import type { Message } from "@/lib/pipeline/types";

interface Snapshot {
  smsPhone?: string;
  id: string;
  messages: TimelineMessage[];
  partial: boolean;
}

export function useTimeline(id: string | undefined, live: Message[]) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const { signal } = controller;
    let pending = false;
    async function load() {
      if (!id || pending || signal.aborted) return;
      pending = true;
      try {
        const response = await fetch(
          "/api/agent/pipeline/history?id=" + encodeURIComponent(id),
          {
            cache: "no-store",
            signal,
          },
        );
        if (!response.ok) throw new Error();
        const data: Snapshot = await response.json();
        if (!Array.isArray(data.messages)) throw new Error();
        if (!signal.aborted)
          setSnapshot({ id, smsPhone: data.smsPhone, messages: data.messages, partial: data.partial });
      } catch {
        if (!signal.aborted)
          setSnapshot((old) => ({
            id,
            messages: old?.id === id ? old.messages : [],
            partial: true,
          }));
      } finally {
        pending = false;
      }
    }
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 60000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [id, attempt]);

  const history = id && snapshot?.id === id ? snapshot : undefined;
  const messages = useMemo(
    () => timeline(live, history?.messages ?? []),
    [history, live],
  );
  return {
    messages,
    smsPhone: history?.smsPhone,
    loading: Boolean(id && !history),
    partial: history?.partial,
    retry: () => retry((n) => n + 1),
  };
}
