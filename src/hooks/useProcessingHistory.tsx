import { useCallback, useState } from 'react';
import type { ProcessingHistoryItem } from '@/types';

const LOCAL_HISTORY_KEY = 'docuflow:local_history';
const MAX_HISTORY_ITEMS = 50;

function readLocalHistory(): ProcessingHistoryItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<
      Omit<ProcessingHistoryItem, 'createdAt' | 'completedAt'> & {
        createdAt: string | null;
        completedAt: string | null;
      }
    >;
    return parsed.map((item) => ({
      ...item,
      createdAt: item.createdAt ? new Date(item.createdAt) : null,
      completedAt: item.completedAt ? new Date(item.completedAt) : null,
    }));
  } catch {
    return [];
  }
}

function writeLocalHistory(items: ProcessingHistoryItem[]): void {
  try {
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(items.slice(0, MAX_HISTORY_ITEMS)));
  } catch {
    // Ignore storage errors
  }
}

export function useProcessingHistory() {
  const [items, setItems] = useState<ProcessingHistoryItem[]>(() => readLocalHistory());

  const refresh = useCallback(() => {
    setItems(readLocalHistory());
  }, []);

  const addItem = useCallback((entry: Omit<ProcessingHistoryItem, 'id'>) => {
    const newItem: ProcessingHistoryItem = {
      ...entry,
      id: typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    };
    setItems((prev) => {
      const next = [newItem, ...prev].slice(0, MAX_HISTORY_ITEMS);
      writeLocalHistory(next);
      return next;
    });
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => {
      const next = prev.filter((item) => item.id !== id);
      writeLocalHistory(next);
      return next;
    });
  }, []);

  const clearHistory = useCallback(() => {
    try {
      localStorage.removeItem(LOCAL_HISTORY_KEY);
    } catch {
      // Ignore storage errors
    }
    setItems([]);
  }, []);

  return {
    items,
    refresh,
    addItem,
    removeItem,
    clearHistory,
  };
}
