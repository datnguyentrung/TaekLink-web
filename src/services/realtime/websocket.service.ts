export class WebSocketService {
  private socket: WebSocket | null = null;

  connect(url: string, onMessage: (data: unknown) => void): void {
    this.disconnect();
    this.socket = new WebSocket(url);
    this.socket.onmessage = (event) => {
      try {
        onMessage(JSON.parse(String(event.data)));
      } catch {
        onMessage(event.data);
      }
    };
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
  }
}

export const websocketService = new WebSocketService();
