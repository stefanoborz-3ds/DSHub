import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { TABLE_QUERY_KEYS } from '@/api/client';

export type RealtimeStatus = 'connecting' | 'live' | 'offline';

/**
 * Sottoscrive le modifiche del database (Supabase Realtime, filtrate da RLS) e
 * invalida le query interessate: ciò che un rappresentante pubblica appare
 * subito a tutta la classe senza ricaricare la pagina.
 */
export function useRealtimeSync(userId: string): RealtimeStatus {
  const qc = useQueryClient();
  const [status, setStatus] = useState<RealtimeStatus>('connecting');

  useEffect(() => {
    const pending = new Set<string>();
    let timer: number | undefined;
    let wasDisconnected = false;

    const flush = () => {
      const keys = new Set([...pending].flatMap((t) => TABLE_QUERY_KEYS[t] ?? []));
      pending.clear();
      qc.invalidateQueries({ predicate: (q) => keys.has(String(q.queryKey[0])) });
    };

    const channel = supabase.channel(`agenda-sync-${userId}`);
    for (const table of Object.keys(TABLE_QUERY_KEYS)) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        pending.add(table);
        window.clearTimeout(timer);
        timer = window.setTimeout(flush, 250);
      });
    }
    channel.subscribe((s) => {
      if (s === 'SUBSCRIBED') {
        setStatus('live');
        // Dopo una disconnessione ricarichiamo tutto: potremmo aver perso eventi
        if (wasDisconnected) qc.invalidateQueries();
        wasDisconnected = false;
      } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') {
        setStatus('offline');
        wasDisconnected = true;
      }
    });

    return () => {
      window.clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [qc, userId]);

  return status;
}
