import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { apiOrigin } from '../../apiOrigin';
import { live } from '../../contexts/WebSocketService';

export default function useTeams(onPage) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const request = useRef(null);
  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await axios.get(apiOrigin + '/chef/collaborations', { signal: controller.signal });
      if (!controller.signal.aborted) {
        setData(response.data);
        setFailed(false);
      }
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    }
  }, []);
  useEffect(() => {
    refresh();
    const stop = live.addListener(event => {
      if (event.type === 'TEAM_UPDATE' || event.type === 'CONNECT') refresh();
    });
    const timer = onPage && setInterval(refresh, 30000);
    return () => { stop(); clearInterval(timer); request.current?.abort(); };
  }, [onPage, refresh]);
  return { data, failed, refresh };
}
