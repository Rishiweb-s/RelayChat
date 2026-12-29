import type { Server as SocketIOServer } from 'socket.io';

let ioRef: SocketIOServer | null = null;

export const setIoServer = (io: SocketIOServer): void => {
  ioRef = io;
};

export const getIoServer = (): SocketIOServer | null => ioRef;

export const disconnectUserSockets = (userId: string): void => {
  if (!ioRef) return;
  ioRef.in(`user:${userId}`).disconnectSockets(true);
};
