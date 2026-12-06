import { useEffect, useReducer, useRef } from "react";
import type { RefObject } from "react";
import {
  initialNotificationState,
  notificationDetailsText,
  notificationReducer,
} from "../state/notificationState";
import type {
  NotificationAction,
  NotificationInput,
  NotificationOwner,
} from "../state/notificationState";

export interface PendingJobOwner {
  owner: NotificationOwner;
  timestamp: number;
}

export interface TerminalJobOwner {
  owner: NotificationOwner;
  jobID: string;
  status: string;
}

interface Options {
  /** File the workbench shows; file-scoped notices publish only while it is attached. */
  activeIdRef: RefObject<string | null>;
  editorFileIdRef: RefObject<string | null>;
}

/**
 * Operation-scoped workbench notifications: each operation reserves an owner,
 * publishes through the reducer's ordering rules and finishes explicitly. The
 * helpers read refs only, so callbacks captured at mount stay correct.
 */
export function useOperationNotifications({ activeIdRef, editorFileIdRef }: Options) {
  const [notificationState, dispatchNotification] = useReducer(notificationReducer, initialNotificationState);
  const notificationRef = useRef(initialNotificationState);
  const notificationSequenceRef = useRef(0);
  const pendingJobOwnerRef = useRef<PendingJobOwner | null>(null);
  const terminalOwnerByOperationRef = useRef(new Map<string, TerminalJobOwner>());
  notificationRef.current = notificationState;

  const applyNotificationAction = (action: NotificationAction): boolean => {
    const previous = notificationRef.current;
    const next = notificationReducer(previous, action);
    if (next === previous) return false;
    notificationRef.current = next;
    dispatchNotification(action);
    return true;
  };

  const beginOperation = (
    operation: string,
    options: { fileId?: string; path?: string; jobCandidate?: boolean } = {},
  ): NotificationOwner => {
    const sequence = ++notificationSequenceRef.current;
    const owner: NotificationOwner = {
      operationId: `ui-${sequence}`,
      sequence,
      operation,
      ...(options.fileId ? { fileId: options.fileId } : {}),
      ...(options.path ? { path: options.path } : {}),
    };
    applyNotificationAction({ type: "reserve", owner });
    if (options.jobCandidate) pendingJobOwnerRef.current = { owner, timestamp: Date.now() };
    else {
      const pending = pendingJobOwnerRef.current;
      if (pending && pending.owner.sequence < owner.sequence) pendingJobOwnerRef.current = null;
    }
    return owner;
  };

  const finishOperation = (owner: NotificationOwner) => {
    if (pendingJobOwnerRef.current?.owner.operationId === owner.operationId) {
      pendingJobOwnerRef.current = null;
    }
    terminalOwnerByOperationRef.current.delete(owner.operationId);
  };

  const publishOperation = (owner: NotificationOwner, input: NotificationInput): boolean => {
    if (
      owner.fileId
      && (activeIdRef.current !== owner.fileId || editorFileIdRef.current !== owner.fileId)
    ) return false;
    const terminal = terminalOwnerByOperationRef.current.get(owner.operationId);
    let publishOwner = owner;
    let publishInput = input;
    if (terminal) {
      if (terminal.status === "cancelled" && input.severity === "error") return false;
      if (terminal.status !== "completed" && input.severity === "success") return false;
      publishOwner = terminal.owner;
      const inputMessage = String(input.message ?? "").slice(0, 600);
      const inputDetails = input.details == null ? "" : String(input.details).slice(0, 4_096);
      const jobDetails = `Job ID: ${terminal.jobID}\nStatus: ${terminal.status}`;
      publishInput = input.severity === "success"
        ? {
            ...input,
            message: `${publishOwner.operation} completed — ${inputMessage}`,
            details: [jobDetails, inputDetails].filter(Boolean).join("\n"),
          }
        : {
            ...input,
            message: `${publishOwner.operation} failed`,
            details: [jobDetails, inputMessage, inputDetails].filter(Boolean).join("\n"),
          };
    }
    const accepted = applyNotificationAction({ type: "publish", owner: publishOwner, input: publishInput });
    const published = notificationRef.current.current;
    if (accepted && published?.operationId === publishOwner.operationId && published.severity === "error") {
      console.error("Quarry operation failed", {
        operation: published.operation,
        operationId: published.operationId,
        sequence: published.sequence,
        fileId: published.fileId ?? "",
        message: published.message,
        details: published.details ?? "",
      });
    }
    return accepted;
  };

  const notifyInstant = (
    operation: string,
    input: NotificationInput,
    options: { fileId?: string; path?: string } = {},
  ): NotificationOwner => {
    const owner = beginOperation(operation, options);
    publishOperation(owner, input);
    return owner;
  };

  useEffect(() => {
    const current = notificationState.current;
    if (current?.expiresAt == null) return;
    const delay = Math.max(0, current.expiresAt - Date.now());
    const timer = window.setTimeout(() => {
      applyNotificationAction({
        type: "expire",
        operationId: current.operationId,
        sequence: current.sequence,
        now: Date.now(),
      });
    }, delay);
    return () => window.clearTimeout(timer);
    // The action helper is ref-backed; current identity owns this timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notificationState.current]);

  const copyNotificationDetails = async () => {
    const current = notificationRef.current.current;
    if (!current) return;
    try {
      await navigator.clipboard.writeText(notificationDetailsText(current));
    } catch (cause: unknown) {
      const message = cause instanceof Error ? cause.message : String(cause);
      console.error("Unable to copy bounded notification details", message.slice(0, 600));
    }
  };

  return {
    notificationState,
    pendingJobOwnerRef,
    terminalOwnerByOperationRef,
    applyNotificationAction,
    beginOperation,
    finishOperation,
    publishOperation,
    notifyInstant,
    copyNotificationDetails,
  };
}

export type OperationNotifications = ReturnType<typeof useOperationNotifications>;
