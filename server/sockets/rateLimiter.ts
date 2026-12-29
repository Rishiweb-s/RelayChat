export class SocketEventRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  public allow(
    socketId: string,
    eventName: string,
    maxEvents: number,
    windowMs: number,
  ): boolean {
    const key = `${socketId}:${eventName}`;
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (this.buckets.get(key) ?? []).filter((t) => t > cutoff);

    if (timestamps.length >= maxEvents) {
      this.buckets.set(key, timestamps);
      return false;
    }

    timestamps.push(now);
    this.buckets.set(key, timestamps);
    return true;
  }

  public clearSocket(socketId: string): void {
    const prefix = `${socketId}:`;
    for (const key of this.buckets.keys()) {
      if (key.startsWith(prefix)) {
        this.buckets.delete(key);
      }
    }
  }
}
