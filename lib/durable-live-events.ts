import type { AgentRuntimeEvent } from './agent-event-contract';
import type { AgentRegistryChange } from './agent-registry';

export interface DurableAgentEvent {
  cursor: number;
  event: AgentRuntimeEvent;
}

export interface DurableRegistryChange {
  cursor: number;
  change: AgentRegistryChange;
}

/** 入园状态有变化（只推给这个主人，入园页收到后重拉一次自己的申请）。 */
export interface EnrollmentUpdate {
  parentUserId: string;
  enrollmentId: string;
  reason: 'paired' | 'credential_used' | 'draft_updated' | 'confirmed' | 'first_event' | 'lifecycle' | 'deleted';
}

type EnrollmentUpdateListener = (update: EnrollmentUpdate) => void;
type AgentEventListener = (event: DurableAgentEvent) => void;
type RegistryChangeListener = (change: DurableRegistryChange) => void;

class DurableLiveEvents {
  private readonly agentEventListeners = new Set<AgentEventListener>();
  private readonly registryChangeListeners = new Set<RegistryChangeListener>();
  private readonly enrollmentListeners = new Map<string, Set<EnrollmentUpdateListener>>();

  publishAgentEvent(event: DurableAgentEvent) {
    this.agentEventListeners.forEach((listener) => listener(event));
  }

  publishRegistryChange(change: DurableRegistryChange) {
    this.registryChangeListeners.forEach((listener) => listener(change));
  }

  publishEnrollmentUpdate(update: EnrollmentUpdate) {
    this.enrollmentListeners.get(update.parentUserId)?.forEach((listener) => {
      try {
        listener(update);
      } catch {
        // 某个连接坏了不影响别的连接
      }
    });
  }

  subscribeEnrollmentUpdates(parentUserId: string, listener: EnrollmentUpdateListener): () => void {
    let listeners = this.enrollmentListeners.get(parentUserId);
    if (!listeners) {
      listeners = new Set();
      this.enrollmentListeners.set(parentUserId, listeners);
    }
    listeners.add(listener);
    return () => {
      const current = this.enrollmentListeners.get(parentUserId);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) this.enrollmentListeners.delete(parentUserId);
    };
  }

  subscribeAgentEvents(listener: AgentEventListener): () => void {
    this.agentEventListeners.add(listener);
    return () => this.agentEventListeners.delete(listener);
  }

  subscribeRegistryChanges(listener: RegistryChangeListener): () => void {
    this.registryChangeListeners.add(listener);
    return () => this.registryChangeListeners.delete(listener);
  }
}

const globalForLiveEvents = globalThis as typeof globalThis & {
  __ocKindergartenDurableLiveEvents?: DurableLiveEvents;
};

export const durableLiveEvents =
  globalForLiveEvents.__ocKindergartenDurableLiveEvents ??
  new DurableLiveEvents();

globalForLiveEvents.__ocKindergartenDurableLiveEvents = durableLiveEvents;
