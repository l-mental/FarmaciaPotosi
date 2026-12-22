import { createClient, SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  isConnected: boolean;
  lastSyncAt: string | null;
}

export const SUPABASE_SETUP_SQL = `-- Script de configuración para Farma en Supabase
-- Pega esto en el "SQL Editor" de tu proyecto de Supabase (gratuito) y haz clic en "RUN":

CREATE TABLE IF NOT EXISTS farma_sync (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE farma_sync ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'farma_sync' AND policyname = 'Permiso Completo FarmaPOS'
  ) THEN
    CREATE POLICY "Permiso Completo FarmaPOS" ON farma_sync FOR ALL USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Activar sincronización en tiempo real
ALTER PUBLICATION supabase_realtime ADD TABLE farma_sync;
`;

export const normalizeSupabaseUrl = (rawUrl: string): string => {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  let trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return '';
  if (trimmed.includes('restful-api.dev')) return '';

  // Automatically prepend https:// if missing
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }

  try {
    const parsed = new URL(trimmed);
    if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname && parsed.hostname.includes('.')) {
      return parsed.origin;
    }
  } catch {
    return '';
  }
  return '';
};

export const isValidSupabaseConfig = (url: string, anonKey: string): boolean => {
  if (!url || !anonKey) return false;
  const cleanUrl = normalizeSupabaseUrl(url);
  const cleanKey = anonKey.trim();
  return Boolean(cleanUrl && cleanKey && cleanKey.length >= 10 && cleanUrl.startsWith('http'));
};

let clientInstance: SupabaseClient | null = null;
let realtimeChannel: any = null;

export const getStoredSupabaseConfig = (): { url: string; anonKey: string } => {
  let localUrlRaw = '';
  let localKey = '';
  try {
    localUrlRaw = localStorage.getItem('FARMA_SUPABASE_URL') || '';
    localKey = localStorage.getItem('FARMA_SUPABASE_KEY') || '';
  } catch {
    // ignore
  }
  
  const env = (import.meta as any).env || {};
  const envUrlRaw = 
    env.VITE_SUPABASE_URL || 
    env.SUPABASE_URL || 
    env.STORAGE_SUPABASE_URL || 
    env.STORAGE_URL || 
    env.VITE_STORAGE_URL || 
    env.NEXT_PUBLIC_SUPABASE_URL || 
    env.NEXT_PUBLIC_STORAGE_SUPABASE_URL || 
    '';
  const envKey = 
    env.VITE_SUPABASE_ANON_KEY || 
    env.SUPABASE_ANON_KEY || 
    env.STORAGE_SUPABASE_ANON_KEY || 
    env.STORAGE_ANON_KEY || 
    env.SUPABASE_KEY || 
    env.STORAGE_KEY || 
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 
    env.NEXT_PUBLIC_STORAGE_SUPABASE_ANON_KEY || 
    '';

  const normalizedLocal = normalizeSupabaseUrl(localUrlRaw);
  const normalizedEnv = normalizeSupabaseUrl(envUrlRaw);

  const finalUrl = normalizedLocal || normalizedEnv;
  const finalKey = (localKey && localKey.trim()) || (envKey && envKey.trim()) || '';

  // If localUrl was stored as an invalid URL or placeholder, clean it up so it never causes errors
  if (localUrlRaw && !normalizedLocal) {
    try {
      localStorage.removeItem('FARMA_SUPABASE_URL');
      localStorage.removeItem('FARMA_SUPABASE_KEY');
    } catch {}
  }

  return {
    url: finalUrl,
    anonKey: finalKey
  };
};

export const getSupabaseClient = (): SupabaseClient | null => {
  if (clientInstance) return clientInstance;
  const { url, anonKey } = getStoredSupabaseConfig();
  if (!isValidSupabaseConfig(url, anonKey)) {
    return null;
  }
  try {
    clientInstance = createClient(url, anonKey, {
      auth: { persistSession: false }
    });
    return clientInstance;
  } catch (e) {
    console.warn('Supabase no inicializado (usando modo automático local y tiempo real):', e);
    return null;
  }
};

export const saveSupabaseCredentials = (url: string, anonKey: string): SupabaseClient => {
  const cleanUrl = normalizeSupabaseUrl(url);
  const cleanKey = anonKey.trim();

  if (!cleanUrl) {
    throw new Error('La URL de Supabase no es válida. Debe ser una dirección como https://xxxx.supabase.co');
  }
  if (!cleanKey || cleanKey.length < 10) {
    throw new Error('La clave anónima (anon key) no es válida.');
  }

  localStorage.setItem('FARMA_SUPABASE_URL', cleanUrl);
  localStorage.setItem('FARMA_SUPABASE_KEY', cleanKey);

  if (realtimeChannel) {
    realtimeChannel.unsubscribe();
    realtimeChannel = null;
  }

  clientInstance = createClient(cleanUrl, cleanKey, {
    auth: { persistSession: false }
  });

  return clientInstance;
};

export const removeSupabaseCredentials = () => {
  localStorage.removeItem('FARMA_SUPABASE_URL');
  localStorage.removeItem('FARMA_SUPABASE_KEY');
  localStorage.removeItem('FARMA_SUPABASE_LAST_SYNC');
  if (realtimeChannel) {
    realtimeChannel.unsubscribe();
    realtimeChannel = null;
  }
  clientInstance = null;
};

export const testSupabaseConnection = async (url: string, anonKey: string): Promise<{ success: boolean; message: string; tableReady: boolean }> => {
  try {
    const cleanUrl = normalizeSupabaseUrl(url);
    const cleanKey = anonKey ? anonKey.trim() : '';

    if (!cleanUrl) {
      return { 
        success: false, 
        message: 'URL inválida. Debe ser una dirección web válida como https://xxxx.supabase.co', 
        tableReady: false 
      };
    }
    if (!cleanKey || cleanKey.length < 10) {
      return { 
        success: false, 
        message: 'Clave anónima vacía o demasiado corta.', 
        tableReady: false 
      };
    }

    const testClient = createClient(cleanUrl, cleanKey, {
      auth: { persistSession: false }
    });

    const { data, error } = await testClient
      .from('farma_sync')
      .select('id')
      .limit(1);

    if (error) {
      if (error.code === '42P01' || error.message.includes('farma_sync') || error.message.includes('does not exist')) {
        return {
          success: true,
          tableReady: false,
          message: 'Conexión exitosa a Supabase, pero falta crear la tabla "farma_sync". Copia el script SQL y ejecútalo en el SQL Editor de Supabase.'
        };
      }
      return { success: false, message: error.message, tableReady: false };
    }

    return {
      success: true,
      tableReady: true,
      message: '¡Conexión exitosa y tabla farma_sync lista para sincronizar!'
    };
  } catch (err: any) {
    return { success: false, message: err.message || 'Error de red al conectar.', tableReady: false };
  }
};

let medPushQueue: Promise<any> = Promise.resolve();

export const pushCollectionToSupabase = async (
  collectionId: string,
  data: any,
  options?: { skipBroadcast?: boolean }
): Promise<boolean> => {
  let saved = false;
  const client = getSupabaseClient();

  // 1. Cliente directo de Supabase en el navegador (fuente autoritativa principal)
  if (client) {
    try {
      const { error } = await client
        .from('farma_sync')
        .upsert({
          id: collectionId,
          data: data,
          updated_at: new Date().toISOString()
        }, { onConflict: 'id' });
      if (!error) {
        saved = true;
      } else {
        console.warn(`Error guardando "${collectionId}" en Supabase:`, error.message);
      }
    } catch (e) {
      console.warn(`Error directo Supabase upsert (${collectionId}):`, e);
    }
  } else {
    // 2. Fallback al endpoint serverless /api/sync solo si no hay cliente directo configurado
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ collection: collectionId, data })
      });
      if (res.ok) {
        saved = true;
      }
    } catch (e) {
      console.debug('Error en /api/sync:', e);
    }
  }

  if (saved) {
    try {
      localStorage.setItem('FARMA_SUPABASE_LAST_SYNC', new Date().toISOString());
    } catch {}
  }

  if (client && !options?.skipBroadcast) {
    if (collectionId === 'staff') {
      broadcastViaSupabase('STAFF_UPDATED', { staff: data });
    } else {
      try {
        const serializedSize = JSON.stringify(data)?.length || 0;
        if (serializedSize < 200000) {
          broadcastViaSupabase('COLLECTION_UPDATED', { collectionId, data });
        } else {
          // Para catálogos grandes (>200KB), enviar señal ligera para que otras PCs descarguen el cambio
          broadcastViaSupabase('COLLECTION_PING', { collectionId, timestamp: Date.now() });
        }
      } catch {}
    }
  }

  return saved;
};

export const pullCollectionFromSupabase = async (
  collectionId: string
): Promise<{ success: boolean; data?: any; error?: string }> => {
  const client = getSupabaseClient();
  if (client) {
    try {
      const { data, error } = await client
        .from('farma_sync')
        .select('id, data, updated_at')
        .eq('id', collectionId)
        .maybeSingle();

      if (!error) {
        return { success: true, data: data?.data };
      }
      return { success: false, error: error.message };
    } catch (e: any) {
      return { success: false, error: e?.message || 'Error consultando colección' };
    }
  }

  try {
    const res = await fetch('/api/sync', { cache: 'no-store' });
    if (res.ok) {
      const json = await res.json();
      if (json?.source === 'cloud_sync' && json?.data && collectionId in json.data) {
        return { success: true, data: json.data[collectionId] };
      }
    }
  } catch {}

  return { success: false, error: 'Sin conexión a base de datos' };
};

export const pushMedicationsMergedToSupabase = (params: {
  upserted?: any[];
  deletedIds?: string[];
  replaceAll?: any[];
  localFallback?: any[];
}): Promise<{ success: boolean; merged?: any[] }> => {
  const run = async (): Promise<{ success: boolean; merged?: any[] }> => {
    const sortMeds = (list: any[]) =>
      [...list]
        .filter((m) => Boolean(m && typeof m === 'object' && m.id))
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' }));

    if (params.replaceAll !== undefined) {
      const sorted = sortMeds(params.replaceAll);
      const ok = await pushCollectionToSupabase('medications', sorted);
      return { success: ok, merged: sorted };
    }

    // 1. Leer primero la lista más reciente de Supabase para NO borrar actualizaciones de stock de otras PCs
    const remoteRes = await pullCollectionFromSupabase('medications');
    const baseList: any[] =
      remoteRes.success && Array.isArray(remoteRes.data)
        ? remoteRes.data
        : Array.isArray(params.localFallback)
        ? params.localFallback
        : [];

    const byId = new Map<string, any>();
    for (const item of baseList) {
      if (item && item.id) {
        byId.set(String(item.id), item);
      }
    }

    if (Array.isArray(params.deletedIds)) {
      for (const delId of params.deletedIds) {
        byId.delete(String(delId));
      }
    }

    if (Array.isArray(params.upserted)) {
      for (const incoming of params.upserted) {
        if (!incoming || !incoming.id) continue;
        const key = String(incoming.id);
        const existing = byId.get(key);
        const existingTs = typeof existing?.updatedAt === 'number' ? existing.updatedAt : 0;
        const incomingTs = typeof incoming?.updatedAt === 'number' ? incoming.updatedAt : Date.now();
        // Explicit local mutation from this device must always win even if another device's clock is slightly ahead
        const winningTs = existingTs >= incomingTs ? existingTs + 1 : incomingTs;
        byId.set(key, { ...incoming, updatedAt: winningTs });
      }
    }

    const merged = sortMeds(Array.from(byId.values()));
    const ok = await pushCollectionToSupabase('medications', merged, { skipBroadcast: true });
    if (ok) {
      // Enviar notificación ligera para respaldar cualquier cambio grande
      broadcastViaSupabase('COLLECTION_PING', { collectionId: 'medications', timestamp: Date.now() });
    }
    return { success: ok, merged };
  };

  const next = medPushQueue.then(run, run);
  medPushQueue = next.catch(() => {});
  return next;
};

export const pullAllFromSupabase = async (): Promise<{ success: boolean; data?: Record<string, any>; error?: string }> => {
  let combinedData: Record<string, any> = {};

  // 1. Si Supabase directo está configurado, es la fuente única y autoritativa (evita mezclar caché volátil de /api/sync)
  const client = getSupabaseClient();
  if (client) {
    try {
      const { data, error } = await client
        .from('farma_sync')
        .select('id, data, updated_at');

      if (!error && Array.isArray(data)) {
        data.forEach(item => {
          combinedData[item.id] = item.data;
        });
        try {
          localStorage.setItem('FARMA_SUPABASE_LAST_SYNC', new Date().toISOString());
        } catch {}
        return { success: true, data: combinedData };
      }
    } catch (e) {
      console.debug('Error consultando Supabase directo:', e);
    }
  }

  // 2. Fallback al endpoint serverless /api/sync solo si no hay Supabase directo configurado
  try {
    const res = await fetch('/api/sync', { cache: 'no-store' });
    if (res.ok) {
      const text = await res.text();
      try {
        const json = JSON.parse(text);
        if (json?.source === 'cloud_sync' && json?.data && typeof json.data === 'object' && Object.keys(json.data).length > 0) {
          combinedData = { ...combinedData, ...json.data };
          try {
            localStorage.setItem('FARMA_SUPABASE_LAST_SYNC', new Date().toISOString());
          } catch {}
          return { success: true, data: combinedData };
        }
      } catch {}
    }
  } catch (e) {
    console.debug('Error consultando /api/sync:', e);
  }

  return { success: false, error: 'No se pudo conectar a la base de datos' };
};

export const checkSupabaseTableReady = async (): Promise<{ ready: boolean; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { ready: false, error: 'No configurado' };

  try {
    const { error } = await client
      .from('farma_sync')
      .select('id')
      .limit(1);

    if (error) {
      if (error.code === '42P01' || error.message.includes('farma_sync') || error.message.includes('does not exist')) {
        return { ready: false, error: 'TABLE_NOT_CREATED' };
      }
      return { ready: false, error: error.message };
    }
    return { ready: true };
  } catch (err: any) {
    return { ready: false, error: err.message };
  }
};

let broadcastChannelInstance: any = null;

export const broadcastViaSupabase = (type: string, payload: any) => {
  const client = getSupabaseClient();
  if (!client) return;

  try {
    if (!broadcastChannelInstance) {
      broadcastChannelInstance = client.channel('farma-global-live');
      broadcastChannelInstance.subscribe();
    }
    broadcastChannelInstance.send({
      type: 'broadcast',
      event: 'farma_event',
      payload: {
        type,
        payload,
        timestamp: Date.now()
      }
    });
  } catch (e) {
    console.debug('Error broadcasting via Supabase:', e);
  }
};

export const subscribeToRealtimeChanges = (
  onRemoteChange: (collectionId: string, data: any) => void,
  onBroadcastEvent?: (type: string, payload: any) => void
): (() => void) => {
  const client = getSupabaseClient();
  if (!client) return () => {};

  if (realtimeChannel) {
    realtimeChannel.unsubscribe();
    realtimeChannel = null;
  }

  try {
    realtimeChannel = client
      .channel('farma-global-live')
      // 1. Mensajería instantánea directa (funciona sin tablas)
      .on('broadcast', { event: 'farma_event' }, (payload: any) => {
        if (payload?.payload) {
          const { type, payload: eventPayload } = payload.payload;
          if (type && onBroadcastEvent) {
            onBroadcastEvent(type, eventPayload);
          }
        }
      })
      // 2. Cambios en base de datos Postgres (cuando la tabla farma_sync está creada)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'farma_sync' },
        (payload: any) => {
          if (payload.new && payload.new.id && payload.new.data) {
            onRemoteChange(payload.new.id, payload.new.data);
          }
        }
      )
      .subscribe();

    broadcastChannelInstance = realtimeChannel;

    return () => {
      if (realtimeChannel) {
        realtimeChannel.unsubscribe();
        realtimeChannel = null;
      }
      broadcastChannelInstance = null;
    };
  } catch (e) {
    console.error('Error creando suscripción en tiempo real:', e);
    return () => {};
  }
};
