import { supabase } from "@/lib/supabase";
import type { TelemetryReading } from "@/types/telemetry.types";
import { hasMicAndIrData } from "@/utils/deviceHelpers";

// Raw shape as it comes back from Supabase before flattening the joins
interface RawReadingRow {
  id: string;
  captured_at: string;
  mosquito_count?: number | null;
  image_path: string | null;
  battery_level: number | null;
  temperature_c: number | null;
  humidity_percent: number | null;
  frequency_hz?: number | null;
  beam_break_ms?: number | null;
  device_id: string;
  device: {
    device_code: string;
    barangay: { barangay_name: string } | null;
    device_status: { status_name: string } | null;
  } | null;
}

const READING_SELECT = `
  id,
  captured_at,
  created_at,
  updated_at,
  mosquito_count,
  image_path,
  battery_level,
  temperature_c,
  humidity_percent,
  frequency_hz,
  beam_break_ms,
  device_id,
  ovitrap_devices (
    id,
    device_code,
    latitude,
    longitude,
    barangays ( id, barangay_name, municipality ),
    device_statuses ( id, status_name )
  )
`;

function flattenReading(row: any): TelemetryReading {
  const rawDevice = row.ovitrap_devices ?? row.device;
  const device = Array.isArray(rawDevice) ? rawDevice[0] : rawDevice;

  const rawBarangay = device?.barangays ?? device?.barangay;
  const barangay = Array.isArray(rawBarangay) ? rawBarangay[0] : rawBarangay;

  const rawStatus = device?.device_statuses ?? device?.device_status;
  const deviceStatus = Array.isArray(rawStatus) ? rawStatus[0] : rawStatus;

  const count = row.mosquito_count ?? null;

  return {
    id: row.id,
    captured_at: row.captured_at,
    created_at: row.created_at ?? row.captured_at,
    updated_at: row.updated_at ?? null,
    mosquito_count: count,
    image_path: row.image_path,
    battery_level: row.battery_level,
    temperature_c: row.temperature_c,
    humidity_percent: row.humidity_percent,
    frequency_hz: row.frequency_hz ?? null,
    beam_break_ms: row.beam_break_ms ?? null,
    device_id: row.device_id,
    device_code: device?.device_code ?? "Unknown",
    latitude: device?.latitude ?? null,
    longitude: device?.longitude ?? null,
    barangay_name: barangay?.barangay_name ?? null,
    municipality: barangay?.municipality ?? null,
    status_name: deviceStatus?.status_name ?? null,
  };
}

/** Most recent readings bounded to a 7-day window, newest first. */
export async function getTelemetry(limit = 200): Promise<TelemetryReading[]> {
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setUTCDate(sevenDaysAgo.getUTCDate() - 7);
  sevenDaysAgo.setUTCHours(0, 0, 0, 0);

  const { data, error } = await supabase
    .from("ovitrap_readings")
    .select(READING_SELECT)
    .gte("captured_at", sevenDaysAgo.toISOString())
    .order("captured_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return ((data ?? []) as unknown as RawReadingRow[]).map(flattenReading);
}

export interface DeviceReadingSummary {
  id: string;
  device_id?: string;
  captured_at: string;
  created_at?: string;
  updated_at?: string | null;
  mosquito_count: number | null;
  battery_level: number | null;
  temperature_c: number | null;
  humidity_percent: number | null;
  frequency_hz?: number | null;
  beam_break_ms?: number | null;
  image_path?: string | null;
  device_code?: string;
  barangay_name?: string | null;
  status_name?: string | null;
}

/** Latest readings for a single trap bounded to a 7-day window, newest first. */
export async function getDeviceReadings(
  deviceId: string,
  limit = 100,
): Promise<DeviceReadingSummary[]> {
  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const nextDayStart = new Date(dayStart);
  nextDayStart.setDate(nextDayStart.getDate() + 1);

  const { data, error } = await supabase
    .from("ovitrap_readings")
    .select(
      "id, device_id, captured_at, created_at, updated_at, mosquito_count, battery_level, temperature_c, humidity_percent, frequency_hz, beam_break_ms, image_path",
    )
    .eq("device_id", deviceId)
    .gte("captured_at", dayStart.toISOString())
    .lt("captured_at", nextDayStart.toISOString())
    .order("captured_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return ((data ?? []) as any[]).map((r) => ({
    ...r,
    captured_at: r.captured_at || r.created_at,
  })) as DeviceReadingSummary[];
}

export interface DeviceMosquitoStats {
  todaySum: number;
  todayPingsCount: number;
  latestCount: number | null;
}

/**
 * Calculates complete mosquito counts and ping metrics for the current local day.
 */
export async function getDeviceMosquitoStats(
  deviceId: string,
): Promise<DeviceMosquitoStats> {
  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const nextDayStart = new Date(dayStart);
  nextDayStart.setDate(nextDayStart.getDate() + 1);
  let todaySum = 0;
  let todayPingsCount = 0;
  let latestCount: number | null = null;
  const pageSize = 1000;

  try {
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("ovitrap_readings")
        .select("captured_at, created_at, mosquito_count, frequency_hz, beam_break_ms")
        .eq("device_id", deviceId)
        .gte("captured_at", dayStart.toISOString())
        .lt("captured_at", nextDayStart.toISOString())
        .order("captured_at", { ascending: false })
        .range(offset, offset + pageSize - 1);

      if (error) throw error;
      const readings = data ?? [];
      if (offset === 0 && readings.length > 0) {
        const firstReading = readings[0];
        latestCount = hasMicAndIrData(firstReading)
          ? (firstReading?.mosquito_count ?? 0)
          : 0;
      }

      for (const reading of readings) {
        if (!hasMicAndIrData(reading)) continue;
        todaySum += reading.mosquito_count ?? 0;
        todayPingsCount++;
      }

      if (readings.length < pageSize) break;
    }
  } catch (error) {
    console.error("Failed to fetch device mosquito stats:", error);
    return { todaySum: 0, todayPingsCount: 0, latestCount: null };
  }

  return {
    todaySum,
    todayPingsCount,
    latestCount,
  };
}


/** Fetch one reading (with joins) by id — used to hydrate realtime inserts. */
export async function getTelemetryById(
  id: string,
): Promise<TelemetryReading | null> {
  const { data, error } = await supabase
    .from("ovitrap_readings")
    .select(READING_SELECT)
    .eq("id", id)
    .single();

  if (error) {
    console.error("Failed to fetch telemetry reading:", error);
    return null;
  }
  return flattenReading(data as unknown as RawReadingRow);
}

/** Counts devices by whether their current status is "Active" or not. */
export async function getDeviceStatusCounts(): Promise<{
  online: number;
  offline: number;
}> {
  const { data, error } = await supabase
    .from("ovitrap_devices")
    .select("device_status:device_statuses ( status_name )");

  if (error) throw error;

  const rows = (data ?? []) as unknown as {
    device_status: { status_name: string } | null;
  }[];

  const online = rows.filter(
    (r) =>
      r.device_status?.status_name === "Active" ||
      r.device_status?.status_name === "Online",
  ).length;
  const offline = rows.length - online;

  return { online, offline };
}

export async function getBarangayOptions(): Promise<string[]> {
  const { data, error } = await supabase
    .from("barangays")
    .select("barangay_name")
    .order("barangay_name", { ascending: true });

  if (error) throw error;
  return (data ?? []).map((r) => r.barangay_name);
}

export async function getDeviceStatusOptions(): Promise<string[]> {
  const { data, error } = await supabase
    .from("device_statuses")
    .select("status_name")
    .order("status_name", { ascending: true });

  if (error) throw error;
  return (data ?? []).map((r) => r.status_name);
}

/**
 * Subscribes to new ovitrap_readings rows as they're inserted.
 * Returns an unsubscribe function — call it on component unmount.
 */
export function subscribeToNewReadings(
  onInsert: (reading: TelemetryReading) => void,
  onUpdate?: (reading: TelemetryReading) => void,
): () => void {
  const channel = supabase
    .channel("ovitrap_readings-realtime")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "ovitrap_readings" },
      async (payload) => {
        // Handle both INSERT and UPDATE
        const record = payload.new as { id?: string };
        if (!record || !record.id) return;
        
        const reading = await getTelemetryById(record.id);
        if (!reading) return;

        if (payload.eventType === "INSERT") {
          onInsert(reading);
        } else if (payload.eventType === "UPDATE" && onUpdate) {
          onUpdate(reading);
        }
      },
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
