const OFFLINE_GRACE_MS = 5000;

export class PresenceRegistry {
  // Tracks every active socket per user (supports multiple browser tabs & devices).
  private readonly userSockets = new Map<string, Set<string>>();
  private readonly disconnectTimers = new Map<string, NodeJS.Timeout>();

  public addConnection(userId: string, socketId: string): { transitionedOnline: boolean } {
    const pendingTimer = this.disconnectTimers.get(userId);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      this.disconnectTimers.delete(userId);
    }

    let sockets = this.userSockets.get(userId);
    const wasOffline = !sockets || sockets.size === 0;
    if (!sockets) {
      sockets = new Set<string>();
      this.userSockets.set(userId, sockets);
    }
    sockets.add(socketId);

    return { transitionedOnline: wasOffline && sockets.size === 1 };
  }

  public removeConnection(
    userId: string,
    socketId: string,
    onFinalOffline: () => void,
  ): void {
    const sockets = this.userSockets.get(userId);
    if (!sockets) return;

    sockets.delete(socketId);
    if (sockets.size > 0) {
      // User still has another open tab or device connected.
      return;
    }

    this.userSockets.delete(userId);

    // Wait briefly so quick reloads or transient blips do not flicker offline.
    const existingTimer = this.disconnectTimers.get(userId);
    if (existingTimer) clearTimeout(existingTimer);

    const timer = setTimeout(() => {
      this.disconnectTimers.delete(userId);
      const current = this.userSockets.get(userId);
      if (!current || current.size === 0) {
        onFinalOffline();
      }
    }, OFFLINE_GRACE_MS);

    timer.unref();
    this.disconnectTimers.set(userId, timer);
  }

  public isOnline(userId: string): boolean {
    const sockets = this.userSockets.get(userId);
    return Boolean(sockets && sockets.size > 0);
  }

  public clearAll(): void {
    for (const timer of this.disconnectTimers.values()) {
      clearTimeout(timer);
    }
    this.disconnectTimers.clear();
    this.userSockets.clear();
  }
}
