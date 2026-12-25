import { socketOrigin } from '../apiOrigin';
// One authenticated connection per application tab. Only durable HTTP state is replayed.
class WebSocketService {
  static getInstance() {
    if (!this.instance) this.instance = new WebSocketService();
    return this.instance;
  }
  listeners = new Set();
  connected = false;
  retries = 0;

  addListener(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  notify(event) {
    for (const fn of this.listeners) {
      try { fn(event); } catch { console.error('Realtime listener failed'); }
    }
  }
  connect(token) {
    if (!token || (this.token === token && this.socket)) return;
    if (token !== this.token) this.disconnect();
    this.token = token;
    clearTimeout(this.timer);
    const socket = this.socket = new WebSocket(socketOrigin);
    socket.onopen = () => {
      if (this.socket === socket) socket.send(JSON.stringify({ type: 'AUTH', token }));
    };
    socket.onmessage = event => {
      if (this.socket !== socket) return;
      let data;
      try { data = JSON.parse(event.data); } catch { return; }
      if (data.type === 'READY') {
        this.connected = true;
        this.retries = 0;
        this.notify({ type: 'CONNECT' });
      } else if (this.connected) this.notify(data);
    };
    socket.onclose = event => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.connected = false;
      this.notify({ type: 'DISCONNECT' });
      if (event.code !== 1008 && this.token === token) {
        this.timer = setTimeout(() => this.connect(token), Math.min(15000, 500 * 2 ** this.retries++));
      }
    };
  }
  send(data) {
    if (this.connected && this.socket?.readyState === WebSocket.OPEN)
      this.socket.send(JSON.stringify(data));
  }
  disconnect() {
    clearTimeout(this.timer);
    const socket = this.socket;
    this.socket = null;
    this.token = null;
    this.connected = false;
    this.retries = 0;
    socket?.close(1000);
  }
  getConnectionStatus() { return this.connected; }
}

export const live = WebSocketService.getInstance();
export default WebSocketService;
