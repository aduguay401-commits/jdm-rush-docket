"use client";

import { useEffect, useReducer, useRef } from "react";
import { fixtures, order } from "@/lib/pipeline/fixtures";
import { applyAction } from "@/lib/pipeline/logic";
import type { Action, Order, Role } from "@/lib/pipeline/types";
import Board from "./Board";
import Drawer from "./Drawer";
import { IconSprite } from "./Icons";
import "./pipeline.css";

interface PreviewState {
  orders: Order[];
  role: Role;
  selected: number | null;
  now: number;
  status: string;
}

type Event =
  | { type: "role"; role: Role }
  | { type: "close" | "dismiss" }
  | { type: "tick"; now: number }
  | { type: "create"; name: string; vehicle: string; now: number }
  | { type: "action"; id: number; action: Action; now: number };

function initialState(now: number): PreviewState {
  return {
    orders: fixtures(now),
    role: "Adam",
    selected: null,
    now,
    status: "",
  };
}

function reduce(state: PreviewState, event: Event): PreviewState {
  switch (event.type) {
    case "tick":
      return { ...state, now: event.now };
    case "role":
      return { ...state, role: event.role, status: `Now viewing as ${event.role}.` };
    case "dismiss":
      return { ...state, status: "" };
    case "close":
      return { ...state, selected: null, status: "" };
    case "create": {
      const id = Math.max(0, ...state.orders.map((o) => o.id)) + 1;
      const lead = order({
        id,
        name: event.name.trim(),
        vehicle: event.vehicle.trim(),
        created: event.now,
        reviewed: false,
      });
      return {
        ...state,
        orders: [lead, ...state.orders],
        now: event.now,
        status: "Lead added to New Leads.",
      };
    }
    case "action": {
      const current = state.orders.find((o) => o.id === event.id);
      if (!current) return state;
      const result = applyAction(current, event.action, state.role, event.now);
      const selected = event.action.type === "read" ? event.id : state.selected;
      return {
        ...state,
        now: event.now,
        selected:
          selected === event.id && result.order.archived ? null : selected,
        orders: state.orders.map((o) => (o === current ? result.order : o)),
        status: result.status,
      };
    }
  }
}

export default function PipelinePreview({
  initialTime,
}: {
  initialTime: number;
}) {
  const [state, dispatch] = useReducer(reduce, initialTime, initialState);
  const { orders, role, now, status, selected } = state;
  const active = orders.find((o) => o.id === selected);
  const opener = useRef<number | null>(null);
  useEffect(() => {
    const timer = window.setInterval(
      () => dispatch({ type: "tick", now: Date.now() }),
      60_000,
    );
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => dispatch({ type: "dismiss" }), 7000);
    return () => window.clearTimeout(timer);
  }, [status]);
  useEffect(() => {
    if (selected !== null) {
      opener.current = selected;
    } else if (opener.current !== null) {
      const button = document.querySelector<HTMLElement>(
        `[data-open="${opener.current}"]`,
      );
      (button ?? document.getElementById("archiveToggle"))?.focus();
      opener.current = null;
    }
  }, [selected]);
  function act(id: number, action: Action) {
    dispatch({ type: "action", id, action, now: Date.now() });
  }
  const common = {
    role,
    now,
    status,
    onRole: (next: Role) => dispatch({ type: "role", role: next }),
  };
  return (
    <div className="pipeline">
      <IconSprite />
      <Board
        {...common}
        orders={orders}
        onOpen={(id) => act(id, { type: "read" })}
        onAction={act}
        onCreate={(name, vehicle) =>
          dispatch({ type: "create", name, vehicle, now: Date.now() })
        }
      />
      {active && (
        <Drawer
          key={active.id}
          {...common}
          order={active}
          onAction={(action) => act(active.id, action)}
          onClose={() => dispatch({ type: "close" })}
        />
      )}
    </div>
  );
}
