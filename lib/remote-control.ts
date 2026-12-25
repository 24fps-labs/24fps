type RemoteClient = (data: unknown) => void;

const globalForRemote = globalThis as unknown as {
  __24fpsRemoteClients?: Map<number, Set<RemoteClient>>;
};

const activeClients: Map<number, Set<RemoteClient>> =
  (globalForRemote.__24fpsRemoteClients ??= new Map<number, Set<RemoteClient>>());

export function registerClient(userId: number, send: RemoteClient) {
  let clients = activeClients.get(userId);
  if (!clients) {
    clients = new Set();
    activeClients.set(userId, clients);
  }
  clients.add(send);

  return () => {
    const current = activeClients.get(userId);
    if (!current) return;

    current.delete(send);
    if (current.size === 0) {
      activeClients.delete(userId);
    }
  };
}

export function sendPlayCommand(userId: number, payload: unknown): boolean {
  const clients = activeClients.get(userId);
  if (!clients || clients.size === 0) return false;

  const list = Array.from(clients);
  for (let i = list.length - 1; i >= 0; i--) {
    const client = list[i];
    try {
      client(payload);
      return true;
    } catch {
      clients.delete(client);
      if (clients.size === 0) {
        activeClients.delete(userId);
      }
    }
  }

  return false;
}