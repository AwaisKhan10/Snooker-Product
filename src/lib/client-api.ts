"use client";

import { handleDemoRequest } from "@/lib/demo-store";

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const result = handleDemoRequest(url, init);
  if (!result.ok) throw new Error(result.error);
  return result.data as T;
}
