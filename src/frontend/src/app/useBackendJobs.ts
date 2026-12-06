import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { Events } from "@wailsio/runtime";
import { FileService } from "../../bindings/github.com/quarry/quarry-wails3";
import { reduceJobEvent } from "../state/jobState";
import type { ActiveJobState, JobEventType } from "../state/jobState";
import type { NotificationOwner } from "../state/notificationState";
import type { OperationNotifications } from "./useOperationNotifications";
import type { Tab } from "./workbenchTypes";

interface Options {
  notifications: OperationNotifications;
  activeIdRef: RefObject<string | null>;
  editorFileIdRef: RefObject<string | null>;
  tabsRef: RefObject<Tab[]>;
}

/**
 * Authoritative backend job lifecycle: the single active job, its progress
 * toast, ID-scoped terminal notifications, cancellation and end waiters.
 */
export function useBackendJobs({ notifications, activeIdRef, editorFileIdRef, tabsRef }: Options) {
  const {
    beginOperation,
    finishOperation,
    publishOperation,
    pendingJobOwnerRef,
    terminalOwnerByOperationRef,
  } = notifications;
  const [job, setJob] = useState<ActiveJobState | null>(null);
  const jobRef = useRef<ActiveJobState | null>(null);
  const jobEndWaitersRef = useRef(new Map<string, Set<() => void>>());
  const jobNotificationOwnersRef = useRef(new Map<string, NotificationOwner>());
  jobRef.current = job;

  const cancelJob = useCallback(async (jobID: string) => {
    const current = jobRef.current;
    if (!current || current.id !== jobID) return;
    const belongsToActiveFile = !current.fileId
      || (activeIdRef.current === current.fileId && editorFileIdRef.current === current.fileId);
    let owner = jobNotificationOwnersRef.current.get(jobID);
    if (!owner && belongsToActiveFile) {
      const path = tabsRef.current.find((tab) => tab.fileId === current.fileId)?.meta.path;
      owner = beginOperation(`Cancel ${current.title}`, { fileId: current.fileId, path });
      jobNotificationOwnersRef.current.set(jobID, owner);
    }
    if (owner) {
      publishOperation(owner, {
        severity: "info",
        message: `Cancellation requested for ${current.title}`,
        details: `Job ID: ${jobID}`,
      });
    }
    try {
      await FileService.CancelJob(jobID);
    } catch (e: any) {
      // The backend rejects stale IDs and jobs that have already committed.
      // Keep a delayed click from affecting any newer job now in the ref.
      if (owner && jobRef.current?.id === jobID) {
        publishOperation(owner, {
          severity: "warning",
          message: "The job could not be cancelled because it is already finishing",
          details: `Job ID: ${jobID}\n${String(e?.message ?? e)}`,
        });
      }
    }
    // The notification helpers and refs are stable for the component lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const waitForJobEnd = useCallback((jobID: string): Promise<void> => {
    if (jobRef.current?.id !== jobID) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const waiters = jobEndWaitersRef.current.get(jobID) ?? new Set<() => void>();
      waiters.add(resolve);
      jobEndWaitersRef.current.set(jobID, waiters);
      // Events execute serially in the browser, but recheck after registration
      // so a React state flush cannot leave a waiter behind for an ended job.
      if (jobRef.current?.id !== jobID) {
        waiters.delete(resolve);
        if (waiters.size === 0) jobEndWaitersRef.current.delete(jobID);
        resolve();
      }
    });
  }, []);

  const cancelJobAndWait = useCallback(async (jobID: string) => {
    const ended = waitForJobEnd(jobID);
    await cancelJob(jobID);
    await ended;
  }, [cancelJob, waitForJobEnd]);

  // Authoritative backend job lifecycle (progress toast + ID-scoped terminal notification).
  useEffect(() => {
    const apply = (type: JobEventType, payload: Record<string, unknown>) => {
      const current = jobRef.current;
      const next = reduceJobEvent(current, type, payload);
      if (next === current) return { accepted: false, current, next };
      jobRef.current = next;
      setJob(next);
      return { accepted: true, current, next };
    };
    const offStart = Events.On("quarry:job-start", (e: any) => {
      const payload = (e?.data ?? {}) as Record<string, unknown>;
      const applied = apply("start", payload);
      const next = applied.next;
      if (!applied.accepted || !next || applied.current?.id === next.id) return;

      const pending = pendingJobOwnerRef.current;
      const pendingIsFresh = pending != null
        && Date.now() - pending.timestamp <= 2_500
        && (!pending.owner.fileId || pending.owner.fileId === next.fileId);
      const path = tabsRef.current.find((tab) => tab.fileId === next.fileId)?.meta.path;
      const belongsToActiveFile = !next.fileId
        || (activeIdRef.current === next.fileId && editorFileIdRef.current === next.fileId);
      const owner = pendingIsFresh
        ? pending!.owner
        : belongsToActiveFile
          ? beginOperation(next.title, { fileId: next.fileId || undefined, path })
          : null;
      pendingJobOwnerRef.current = null;
      jobNotificationOwnersRef.current.clear();
      terminalOwnerByOperationRef.current.clear();
      if (owner) {
        jobNotificationOwnersRef.current.set(next.id, owner);
        publishOperation(owner, {
          severity: "info",
          message: `${next.title} started`,
          details: `Job ID: ${next.id}`,
        });
      }
    });
    const offProg = Events.On("quarry:job-progress", (e: any) => {
      apply("progress", e?.data ?? {});
    });
    const offEnd = Events.On("quarry:job-end", (e: any) => {
      const payload = (e?.data ?? {}) as Record<string, unknown>;
      const jobID = typeof payload.id === "string" ? payload.id.trim() : "";
      const before = jobRef.current;
      const applied = apply("end", payload);
      if (jobID && before?.id === jobID && applied.accepted && applied.next === null) {
        const startedOwner = jobNotificationOwnersRef.current.get(jobID);
        if (startedOwner) finishOperation(startedOwner);
        const status = typeof payload.status === "string" ? payload.status : "failed";
        const belongsToActiveFile = !before.fileId
          || (activeIdRef.current === before.fileId && editorFileIdRef.current === before.fileId);
        if (belongsToActiveFile) {
          const severity = status === "completed" ? "success" : status === "cancelled" ? "info" : "error";
          const terminal = status === "completed" ? "completed" : status === "cancelled" ? "cancelled" : "failed";
          const note = typeof payload.note === "string" ? payload.note : before.note;
          const terminalOwner = beginOperation(before.title, {
            fileId: before.fileId || undefined,
            path: tabsRef.current.find((tab) => tab.fileId === before.fileId)?.meta.path,
          });
          publishOperation(terminalOwner, {
            severity,
            message: `${before.title} ${terminal}`,
            details: [`Job ID: ${jobID}`, `Status: ${status}`, note ? `Note: ${note}` : ""].filter(Boolean).join("\n"),
          });
          if (startedOwner) {
            terminalOwnerByOperationRef.current.set(startedOwner.operationId, {
              owner: terminalOwner,
              jobID,
              status,
            });
          }
          finishOperation(terminalOwner);
        }
        jobNotificationOwnersRef.current.delete(jobID);
      }
      const waiters = jobEndWaitersRef.current.get(jobID);
      const terminalOwnershipAccepted = before?.id !== jobID || (applied.accepted && applied.next === null);
      if (waiters && terminalOwnershipAccepted) {
        jobEndWaitersRef.current.delete(jobID);
        for (const resolve of waiters) resolve();
      }
    });
    return () => { try { offStart(); offProg(); offEnd(); } catch { /* ignore */ } };
    // Subscribed once; every handler reads refs or mount-stable helpers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { job, jobRef, cancelJob, waitForJobEnd, cancelJobAndWait };
}
